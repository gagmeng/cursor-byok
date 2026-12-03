//! Verifies that a base URL's website icon is discovered, sniffed and encoded.
use axum::{
    http::{header, HeaderMap, StatusCode},
    response::IntoResponse,
    routing::get,
    Router,
};

const PNG: &[u8] = &[
    0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, b'D', b'R',
];

async fn fetch(base_url: &str) -> cursor_server::Result<String> {
    let client = reqwest::Client::new();
    cursor_server::control::fetch_icon_data_url(&client, base_url).await
}

async fn serve(router: Router) -> (String, tokio::task::JoinHandle<()>) {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    let server = tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
    (format!("http://{address}"), server)
}

#[tokio::test]
async fn the_declared_icon_link_wins_over_well_known_paths() {
    let router = Router::new()
        .route(
            "/",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "text/html")],
                    r#"<html><head><link rel="icon" href="/brand.png"></head></html>"#,
                )
                    .into_response()
            }),
        )
        .route(
            "/brand.png",
            get(|_: HeaderMap| async {
                ([(header::CONTENT_TYPE, "image/png")], PNG).into_response()
            }),
        )
        .route(
            "/favicon.svg",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "image/svg+xml")],
                    "<svg xmlns=\"http://www.w3.org/2000/svg\"/>",
                )
                    .into_response()
            }),
        );
    let (origin, server) = serve(router).await;

    let icon = fetch(&format!("{origin}/v1")).await.unwrap();
    assert!(icon.starts_with("data:image/png;base64,"), "{icon}");
    server.abort();
}

#[tokio::test]
async fn an_oversized_candidate_is_skipped_and_the_next_one_is_used() {
    let oversized = vec![0x89u8; 90_001];
    let router = Router::new()
        .route("/", get(|| async { StatusCode::NOT_FOUND }))
        .route(
            "/favicon.png",
            get(move || async move {
                ([(header::CONTENT_TYPE, "image/png")], oversized).into_response()
            }),
        )
        .route(
            "/favicon.ico",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "image/x-icon")],
                    [0x00u8, 0x00, 0x01, 0x00],
                )
                    .into_response()
            }),
        );
    let (origin, server) = serve(router).await;

    let icon = fetch(&origin).await.unwrap();
    assert!(icon.starts_with("data:image/x-icon;base64,"), "{icon}");
    server.abort();
}

#[tokio::test]
async fn a_site_without_any_icon_reports_the_host() {
    let router = Router::new().route(
        "/",
        get(|| async {
            (
                [(header::CONTENT_TYPE, "text/html")],
                "<html><head><title>no icon</title></head></html>",
            )
                .into_response()
        }),
    );
    let (origin, server) = serve(router).await;

    let error = fetch(&origin).await.unwrap_err().to_string();
    assert!(error.contains("no website icon found"), "{error}");
    assert!(error.contains("127.0.0.1"), "{error}");
    server.abort();
}

#[tokio::test]
async fn an_html_error_page_is_never_returned_as_an_icon() {
    let router = Router::new().route("/", get(|| async { StatusCode::NOT_FOUND }));
    // Every well-known path answers 200 with an HTML error page, as some CDNs do.
    let router = router.route(
        "/favicon.svg",
        get(|| async {
            (
                [(header::CONTENT_TYPE, "image/svg+xml")],
                "<!DOCTYPE html><html></html>",
            )
                .into_response()
        }),
    );
    let (origin, server) = serve(router).await;

    let error = fetch(&origin).await.unwrap_err().to_string();
    assert!(error.contains("no website icon found"), "{error}");
    server.abort();
}
