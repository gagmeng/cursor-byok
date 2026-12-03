//! Verifies that batch-adding discovered models skips the ones already configured.
#[path = "support/fake_provider.rs"]
mod fake_provider;
#[path = "support/fixtures.rs"]
mod fixtures;

use std::sync::Arc;

use axum::{
    body::{to_bytes, Body},
    http::{header, Request, StatusCode},
    Router,
};
use cursor_server::{
    control::{self, ControlService},
    network::NetworkClients,
    plugin::{PluginRegistry, PluginRuntime},
    store::Store,
};
use serde_json::{json, Value};
use tower::ServiceExt;

async fn control_router(store: &Store) -> Router {
    let runtime = PluginRuntime::managed().unwrap();
    let plugins = PluginRegistry::managed(store.clone(), runtime.clone(), "test".into()).unwrap();
    control::api_router(
        ControlService::new(
            store.clone(),
            Arc::new(fake_provider::FakeProvider::default()),
            runtime,
            plugins,
            NetworkClients::new(store.clone()),
            "test".into(),
        )
        .unwrap(),
    )
}

async fn request(router: Router, method: &str, path: &str, body: Value) -> (StatusCode, Value) {
    let session = router
        .clone()
        .oneshot(
            Request::builder()
                .uri("/__byok-api__/api/session")
                .header("host", "127.0.0.1:3000")
                .header("x-cursor-byok-session", "1")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    let cookie = session.headers()["set-cookie"]
        .to_str()
        .unwrap()
        .split(';')
        .next()
        .unwrap()
        .to_owned();
    let response = router
        .oneshot(
            Request::builder()
                .method(method)
                .uri(path)
                .header("host", "127.0.0.1:3000")
                .header("cookie", cookie)
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(body.to_string()))
                .unwrap(),
        )
        .await
        .unwrap();
    let status = response.status();
    let body = to_bytes(response.into_body(), 256 * 1024).await.unwrap();
    let value = serde_json::from_slice(&body).unwrap_or_else(|_| json!({}));
    (status, value)
}

/// 一次「获取模型」的发现结果:同一个地址与密钥、不同模型 id。显示名称与备注
/// 默认就是模型 id,前端批量构建时就按这个形状提交。
fn discovered(model_id: &str, order: i64) -> Value {
    json!({
        "sort_order": order,
        "display_name": model_id,
        "group_name": null,
        "icon": null,
        "fallback_model_hash": null,
        "type": "openai",
        "base_url": "https://example.com/v1/chat/completions",
        "use_full_url": true,
        "api_key": "shared-key",
        "tooltip_data": model_id,
        "model_id": model_id,
        "reasoning_effort": null,
        "openai_endpoint": "/v1/chat/completions",
        "openai_extra_params_enabled": false,
        "openai_extra_params": {},
        "custom_headers_enabled": false,
        "custom_headers": {},
        "anthropic_extra_params_enabled": false,
        "anthropic_extra_params": {},
        "context_window_tokens": null,
        "max_completion_tokens": null,
        "anthropic_max_tokens": null,
        "anthropic_thinking_effort": null,
        "thinking_budget_tokens": null
    })
}

#[tokio::test]
async fn importing_discovered_models_creates_only_the_missing_ones() {
    let (_directory, store) = fixtures::temp_store().await;
    let router = control_router(&store).await;

    let (status, body) = request(
        router.clone(),
        "POST",
        "/__byok-api__/api/models/import",
        json!({ "models": [discovered("model-a", 1), discovered("model-b", 2)] }),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(body["imported"], 2);
    assert_eq!(body["skipped"], 0);
    assert_eq!(body["total"], 2);

    // 已配置的 model-a 再导入时跳过,新的 model-c 正常创建;
    // 整体成功而不是像单模型保存那样因重复整批失败。
    let (status, body) = request(
        router,
        "POST",
        "/__byok-api__/api/models/import",
        json!({ "models": [discovered("model-a", 1), discovered("model-c", 3)] }),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(body["imported"], 1);
    assert_eq!(body["skipped"], 1);
    assert_eq!(body["total"], 2);

    let models = store.models().await.unwrap();
    let ids: Vec<_> = models.iter().map(|model| model.model_id.as_str()).collect();
    assert_eq!(ids, ["model-a", "model-b", "model-c"]);
    assert!(models
        .iter()
        .all(|model| model.display_name == model.model_id && model.tooltip_data == model.model_id));
}

#[tokio::test]
async fn importing_the_same_batch_twice_adds_no_rows() {
    let (_directory, store) = fixtures::temp_store().await;
    let router = control_router(&store).await;
    let batch = json!({ "models": [discovered("model-a", 1), discovered("model-b", 2)] });

    let (_, first) = request(
        router.clone(),
        "POST",
        "/__byok-api__/api/models/import",
        batch.clone(),
    )
    .await;
    assert_eq!(first["imported"], 2);

    let (status, second) = request(
        router.clone(),
        "POST",
        "/__byok-api__/api/models/import",
        batch,
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{second}");
    assert_eq!(second["imported"], 0);
    assert_eq!(second["skipped"], 2);
    assert_eq!(store.models().await.unwrap().len(), 2);

    // 整批都已存在时,再点一次导入也不应报错。
    let (_, all_existing) = request(
        router,
        "POST",
        "/__byok-api__/api/models/import",
        json!({ "models": [discovered("model-a", 1)] }),
    )
    .await;
    assert_eq!(all_existing["imported"], 0);
    assert_eq!(all_existing["skipped"], 1);
}

#[tokio::test]
async fn an_invalid_model_rejects_the_whole_import_without_saving_a_subset() {
    let (_directory, store) = fixtures::temp_store().await;
    let router = control_router(&store).await;

    let mut broken = discovered("model-b", 2);
    broken["api_key"] = json!("");
    let (status, body) = request(
        router,
        "POST",
        "/__byok-api__/api/models/import",
        json!({ "models": [discovered("model-a", 1), broken] }),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "{body}");
    assert!(
        store.models().await.unwrap().is_empty(),
        "a batch with one invalid model must not save the valid others"
    );
}

#[tokio::test]
async fn importing_nothing_reports_zero_totals() {
    let (_directory, store) = fixtures::temp_store().await;

    let (status, body) = request(
        control_router(&store).await,
        "POST",
        "/__byok-api__/api/models/import",
        json!({ "models": [] }),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(body["imported"], 0);
    assert_eq!(body["skipped"], 0);
    assert_eq!(body["total"], 0);
    assert!(store.models().await.unwrap().is_empty());
}
