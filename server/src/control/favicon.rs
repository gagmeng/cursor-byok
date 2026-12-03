//! Fetches a website icon for a provider's base URL and encodes it as a data URL.
use std::time::Duration;

use base64::{engine::general_purpose::STANDARD, Engine};
use scraper::{Html, Selector};
use url::Url;

use crate::{Error, Result};

/// Rendered at 18–38 px; 90 KB is already far beyond any real favicon.
const MAX_ICON_BYTES: usize = 90_000;
const MAX_CANDIDATES: usize = 6;
const REQUEST_TIMEOUT: Duration = Duration::from_secs(8);
/// Bounds the whole probe. Six candidates at 8 s each would otherwise hang the
/// settings page for most of a minute on a slow host.
const OVERALL_TIMEOUT: Duration = Duration::from_secs(15);

pub async fn fetch_icon_data_url(client: &reqwest::Client, base_url: &str) -> Result<String> {
    let origin = origin_of(base_url)?;
    let host = origin.host_str().unwrap_or(base_url).to_owned();
    tokio::time::timeout(OVERALL_TIMEOUT, try_candidates(client, &origin, &host))
        .await
        .map_err(|_| Error::Provider(format!("fetching the website icon for {host} timed out")))?
}

fn origin_of(base_url: &str) -> Result<Url> {
    let mut url = crate::model::normalize_request_url(base_url)
        .map(|_| Url::parse(base_url.trim()).expect("validated URL"))?;
    // A base URL points at /v1 or a full endpoint; the site icon lives at the root.
    url.set_path("/");
    url.set_query(None);
    url.set_fragment(None);
    Ok(url)
}

async fn try_candidates(client: &reqwest::Client, origin: &Url, host: &str) -> Result<String> {
    let mut candidates = html_icon_urls(client, origin).await;
    for path in [
        "/favicon.svg",
        "/favicon.png",
        "/favicon.ico",
        "/apple-touch-icon.png",
    ] {
        if let Ok(url) = origin.join(path) {
            if !candidates.contains(&url) {
                candidates.push(url);
            }
        }
    }
    for candidate in candidates.into_iter().take(MAX_CANDIDATES) {
        if let Some(icon) = download_icon(client, &candidate).await {
            return Ok(icon);
        }
    }
    Err(Error::Provider(format!("no website icon found for {host}")))
}

/// The page's own `<link rel="icon">` is the most trustworthy hint; document
/// order is the site's own preference order.
async fn html_icon_urls(client: &reqwest::Client, origin: &Url) -> Vec<Url> {
    let Ok(response) = client
        .get(origin.as_str())
        .timeout(REQUEST_TIMEOUT)
        .header(reqwest::header::ACCEPT, "text/html,*/*")
        .send()
        .await
    else {
        return Vec::new();
    };
    if !response.status().is_success() {
        return Vec::new();
    }
    let Ok(html) = response.text().await else {
        return Vec::new();
    };
    extract_html_icon_urls(origin, &html)
}

fn extract_html_icon_urls(origin: &Url, html: &str) -> Vec<Url> {
    let selector = Selector::parse("link[rel][href]").expect("static selector");
    let document = Html::parse_document(html);
    let mut urls = Vec::new();
    for element in document.select(&selector) {
        let rel = element
            .value()
            .attr("rel")
            .unwrap_or_default()
            .to_ascii_lowercase();
        let is_icon = rel
            .split_whitespace()
            .any(|token| token == "icon" || token == "apple-touch-icon");
        if !is_icon {
            continue;
        }
        let href = element.value().attr("href").unwrap_or_default().trim();
        if href.is_empty() || href.to_ascii_lowercase().starts_with("data:") {
            continue;
        }
        let Ok(url) = origin.join(href) else {
            continue;
        };
        if matches!(url.scheme(), "http" | "https") && !urls.contains(&url) {
            urls.push(url);
        }
    }
    urls
}

async fn download_icon(client: &reqwest::Client, url: &Url) -> Option<String> {
    let response = client
        .get(url.as_str())
        .timeout(REQUEST_TIMEOUT)
        .header(reqwest::header::ACCEPT, "image/*,*/*;q=0.8")
        .send()
        .await
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    let header_mime = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .map(|value| {
            value
                .split(';')
                .next()
                .unwrap_or_default()
                .trim()
                .to_ascii_lowercase()
        });
    let bytes = response.bytes().await.ok()?;
    if bytes.is_empty() || bytes.len() > MAX_ICON_BYTES {
        return None;
    }
    let mime = detect_icon_mime(header_mime.as_deref(), url.path(), &bytes)?;
    Some(format!("data:{mime};base64,{}", STANDARD.encode(&bytes)))
}

/// Magic bytes decide the MIME because servers routinely mislabel icons and
/// answer 200 with an HTML error page.
fn detect_icon_mime(header_mime: Option<&str>, path: &str, bytes: &[u8]) -> Option<&'static str> {
    let head = std::str::from_utf8(&bytes[..bytes.len().min(64)])
        .unwrap_or("")
        .trim_start()
        .to_ascii_lowercase();
    if head.starts_with("<!doctype html") || head.starts_with("<html") {
        return None;
    }
    if bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]) {
        return Some("image/png");
    }
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return Some("image/jpeg");
    }
    if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        return Some("image/gif");
    }
    if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return Some("image/webp");
    }
    if bytes.starts_with(&[0x00, 0x00, 0x01, 0x00]) || bytes.starts_with(&[0x00, 0x00, 0x02, 0x00])
    {
        return Some("image/x-icon");
    }
    if head.starts_with("<svg") || head.contains("<svg") {
        return Some("image/svg+xml");
    }
    match header_mime {
        Some("image/png") => Some("image/png"),
        Some("image/jpeg" | "image/jpg") => Some("image/jpeg"),
        Some("image/webp") => Some("image/webp"),
        Some("image/gif") => Some("image/gif"),
        Some("image/svg+xml") => Some("image/svg+xml"),
        Some("image/x-icon" | "image/vnd.microsoft.icon") => Some("image/x-icon"),
        _ if path.to_ascii_lowercase().ends_with(".ico") => Some("image/x-icon"),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn origin() -> Url {
        Url::parse("https://provider.example/v1").unwrap()
    }

    #[test]
    fn an_html_error_page_is_not_an_image() {
        let page = b"<!DOCTYPE html>\n<html><body>404</body></html>";
        assert_eq!(
            detect_icon_mime(Some("image/png"), "/favicon.ico", page),
            None
        );
    }

    #[test]
    fn icon_links_keep_document_order_and_drop_data_urls() {
        let html = r#"<html><head>
            <link rel="mask-icon" href="/safari.svg">
            <link rel="apple-touch-icon" href="/touch.png">
            <link rel="shortcut icon" href="/first.ico">
            <link rel="icon" href="data:image/png;base64,AAAA">
            <link rel="icon" href="/second.png">
            <link rel="icon" href="/first.ico">
        </head></html>"#;
        let urls = extract_html_icon_urls(&origin(), html);
        assert_eq!(
            urls.iter().map(Url::as_str).collect::<Vec<_>>(),
            [
                "https://provider.example/touch.png",
                "https://provider.example/first.ico",
                "https://provider.example/second.png",
            ]
        );
    }

    #[test]
    fn svg_and_ico_are_sniffed_without_a_content_type() {
        assert_eq!(
            detect_icon_mime(
                None,
                "/favicon.ico",
                b"<svg xmlns=\"http://www.w3.org/2000/svg\"/>"
            ),
            Some("image/svg+xml")
        );
        assert_eq!(
            detect_icon_mime(None, "/favicon", &[0x00, 0x00, 0x01, 0x00, 0x10]),
            Some("image/x-icon")
        );
    }

    #[test]
    fn the_base_url_path_is_dropped_before_probing() {
        assert_eq!(
            origin_of("https://provider.example/v1/chat/completions?x=1")
                .unwrap()
                .as_str(),
            "https://provider.example/"
        );
    }
}
