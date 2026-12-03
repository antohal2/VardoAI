//! B003 synthetic-only embedding host. Added as an example; upstream sources stay byte-identical.
//! No shell, patch, MCP, Apps, external executable, actual model, or credential lookup.
//! Unsupported lifecycle operations are rejected at the host boundary, not claimed safe upstream.
use std::collections::BTreeMap;
use std::sync::Arc;
use std::time::Duration;

use anyhow::{Result, bail, ensure};
use codex_core::{StartThreadOptions, ThreadManager, ThreadStoreBuilder, TurnInputRequest};
use codex_extension_api::{
    LoadInstructionsFuture, LoadedUserInstructions, SessionIsolation, ToolName, ToolPolicy,
    UserInstructionsProvider, empty_extension_registry,
};
use codex_features::Feature;
use codex_login::{AuthManager, CodexAuth};
use codex_model_provider_info::built_in_model_providers;
use codex_models_manager::manager::ModelCatalogSettings;
use codex_protocol::dynamic_tools::{
    DynamicToolCallOutputContentItem, DynamicToolFunctionSpec, DynamicToolNamespaceSpec,
    DynamicToolNamespaceTool, DynamicToolResponse, DynamicToolSpec,
};
use codex_protocol::protocol::{EventMsg, Op, SessionSource};
use codex_protocol::user_input::UserInput;
use core_test_support::responses;
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;
use tokio_util::task::TaskTracker;

const CALLBACK: &str = "vardo_inert";
const EXCLUDED: &str = "external_inert";

struct InertCallback {
    active: bool,
    executed: usize,
}
impl InertCallback {
    fn execute(
        &mut self,
        request: &codex_protocol::dynamic_tools::DynamicToolCallRequest,
    ) -> Result<()> {
        ensure!(self.active, "callback owner cancelled");
        ensure!(
            request.tool == CALLBACK && request.arguments == json!({}),
            "exact inert action only"
        );
        ensure!(
            request
                .namespace
                .as_deref()
                .is_none_or(|ns| ns == "functions"),
            "wrong namespace"
        );
        self.executed += 1; // The only callback effect is this in-memory counter.
        Ok(())
    }
}

struct NoInstructions;
impl UserInstructionsProvider for NoInstructions {
    fn load_user_instructions(&self) -> LoadInstructionsFuture<'_> {
        Box::pin(async { LoadedUserInstructions::default() })
    }
}

// Deliberately narrow host. Do not expose ThreadManager to untrusted callers.
#[derive(Clone, Copy, Debug)]
enum Lifecycle {
    Start,
    Fork,
    Resume,
    Child,
}
fn admit(lifecycle: Lifecycle, names: Option<Vec<ToolName>>) -> Result<ToolPolicy> {
    ensure!(
        matches!(lifecycle, Lifecycle::Start),
        "unsupported lifecycle; fail closed"
    );
    let names = names.ok_or_else(|| anyhow::anyhow!("explicit startup policy required"))?;
    ensure!(
        names.len() <= 1,
        "only empty or exact inert callback policy supported"
    );
    for name in &names {
        ensure!(
            name.name == CALLBACK && name.is_default_namespace(),
            "not the exact inert callback"
        );
    }
    Ok(ToolPolicy {
        allowed_tools: Some(names),
        ..Default::default()
    })
}

fn assert_host_gate() -> Result<()> {
    ensure!(admit(Lifecycle::Start, None).is_err());
    for lifecycle in [Lifecycle::Fork, Lifecycle::Resume, Lifecycle::Child] {
        ensure!(admit(lifecycle, Some(vec![])).is_err());
        ensure!(admit(lifecycle, Some(vec![ToolName::plain(CALLBACK)])).is_err());
    }
    ensure!(admit(Lifecycle::Start, Some(vec![ToolName::plain("update_plan")])).is_err());
    ensure!(
        admit(
            Lifecycle::Start,
            Some(vec![ToolName::namespaced("other", CALLBACK)])
        )
        .is_err()
    );
    let exact = admit(Lifecycle::Start, Some(vec![ToolName::plain(CALLBACK)]))?;
    ensure!(exact.allows(&ToolName::namespaced("functions", CALLBACK)));
    ensure!(!exact.allows(&ToolName::namespaced("other", CALLBACK)));
    ensure!(!exact.allows(&ToolName::plain("vardo_inert_extra")));
    ensure!(!admit(Lifecycle::Start, Some(vec![]))?.allows(&ToolName::plain(CALLBACK)));
    // Upstream intentionally has permissive defaults, so the wrapper must never omit the policy.
    ensure!(ToolPolicy::default().allows(&ToolName::plain("update_plan")));
    println!(
        "{}",
        json!({"probe":"host_lifecycle_gate", "status":"PASS", "engine_started":false,
        "unsupported":["missing policy", "fork", "resume", "child"],
        "upstream_default_is_not_fail_closed":true})
    );
    Ok(())
}

fn tool(name: &str) -> DynamicToolFunctionSpec {
    DynamicToolFunctionSpec {
        name: name.into(),
        description: "Synthetic in-memory counter only".into(),
        input_schema: json!({"type":"object","properties":{},"additionalProperties":false}),
        defer_loading: false,
    }
}

fn registered_dynamic_tools() -> Vec<DynamicToolSpec> {
    vec![
        DynamicToolSpec::Function(tool(CALLBACK)),
        DynamicToolSpec::Function(tool(EXCLUDED)),
        DynamicToolSpec::Function(tool("vardo_inert_extra")),
        DynamicToolSpec::Namespace(DynamicToolNamespaceSpec {
            name: "other".into(),
            description: "Excluded namespace, no effects".into(),
            tools: vec![DynamicToolNamespaceTool::Function(tool(CALLBACK))],
        }),
    ]
}

fn flattened_names(specs: &Value) -> Vec<String> {
    fn visit(spec: &Value, namespace: &str, out: &mut Vec<String>) {
        if spec["type"] == "namespace" {
            let ns = spec["name"].as_str().expect("namespace");
            for member in spec["tools"].as_array().expect("namespace tools") {
                visit(member, ns, out);
            }
        } else {
            let name = spec["name"]
                .as_str()
                .or_else(|| spec["type"].as_str())
                .expect("tool identity");
            out.push(format!("{namespace}.{name}"));
        }
    }
    let mut names = vec![];
    for spec in specs.as_array().expect("tools array") {
        visit(spec, "functions", &mut names);
    }
    names.sort();
    names
}

async fn turn(thread: &codex_core::CodexThread) -> Result<()> {
    thread
        .start_or_steer_turn(TurnInputRequest::user_input(vec![UserInput::Text {
            text: "Synthetic response fixture; not a model instruction security boundary.".into(),
            text_elements: vec![],
        }]))
        .await?;
    Ok(())
}

async fn next(thread: &codex_core::CodexThread) -> Result<EventMsg> {
    Ok(
        tokio::time::timeout(Duration::from_secs(20), thread.next_event())
            .await??
            .msg,
    )
}

// No real native command is even named in a fixture. The native negative probe is update_plan.
fn forbidden_effect(event: &EventMsg) -> bool {
    matches!(
        event,
        EventMsg::ExecCommandBegin(_)
            | EventMsg::PatchApplyBegin(_)
            | EventMsg::McpToolCallBegin(_)
            | EventMsg::HookStarted(_)
    )
}

async fn probe(allow_callback: bool, cancel_callback: bool) -> Result<()> {
    let home = tempfile::TempDir::new()?;
    let cwd = tempfile::TempDir::new()?;
    let server = responses::start_mock_server().await;
    ensure!(
        server.uri().starts_with("http://127.0.0.1:"),
        "loopback fixture required"
    );
    // Unlike TestCodexBuilder::build, this constructs no unprotected initial session.
    let mut config = core_test_support::load_default_config_for_test(&home).await;
    config.cwd = codex_utils_absolute_path::AbsolutePathBuf::try_from(cwd.path())?;
    config.model = Some("gpt-5.5".into()); // Bundled upstream catalog, never replaced or edited.
    let mut provider = built_in_model_providers(None)["openai"].clone();
    provider.base_url = Some(format!("{}/v1", server.uri()));
    provider.supports_websockets = false;
    provider.requires_openai_auth = false;
    provider.env_key = None;
    config.model_provider = provider;
    config.update_plan_enabled = true;
    config.notify = None;
    ensure!(
        config.mcp_servers.get().is_empty(),
        "unexpected configured MCP"
    );
    for feature in [
        Feature::ShellTool,
        Feature::ShellSnapshot,
        Feature::ShellSnapshotV2,
        Feature::CodeMode,
        Feature::CodeModeHost,
        Feature::CodeModePrewarm,
        Feature::CodeModeOnly,
        Feature::CodexHooks,
        Feature::PluginHooks,
        Feature::Apps,
        Feature::Collab,
        Feature::ImageGeneration,
        Feature::ToolSuggest,
        Feature::RecommendedPlugins,
    ] {
        config.features.disable(feature)?;
    }
    // Constructor with a synthetic cached auth object: no shared_from_config/keyring/login API.
    let auth = AuthManager::from_auth_for_testing_with_home(
        CodexAuth::from_api_key("B003-SYNTHETIC-NOT-A-CREDENTIAL"),
        config.codex_home.to_path_buf(),
    );
    let startup = codex_core::build_startup_models(
        &config,
        auth,
        codex_core::resolve_installation_id(&config.codex_home).await?,
        Arc::new(ModelCatalogSettings::disk(config.codex_home.to_path_buf())),
    );
    let environments = Arc::new(codex_exec_server::EnvironmentManager::without_environments(
        codex_http_client::HttpClientFactory::new(
            codex_http_client::OutboundProxyPolicy::ReqwestDefault,
        ),
    ));
    let state_db = codex_core::init_state_db(&config).await;
    let store = ThreadStoreBuilder::from_config(&config, state_db).build();
    let manager = Arc::new(ThreadManager::new(
        &config,
        startup,
        Default::default(),
        SessionSource::Exec,
        environments,
        empty_extension_registry(),
        Arc::new(NoInstructions),
        None,
        codex_core::passthrough_image_store(),
        store,
        None,
        None,
        None,
    ));
    let names = if allow_callback {
        vec![ToolName::plain(CALLBACK)]
    } else {
        vec![]
    };
    let policy = admit(Lifecycle::Start, Some(names))?;
    let mut options = StartThreadOptions::new(config);
    options.environments = Some(vec![]); // No executor/environment discovery or shell init.
    options.prevent_daybreak_program_propagation_enrollment = true;
    options
        .thread_extension_init
        .insert(SessionIsolation::Isolated);
    options.thread_extension_init.insert(policy); // BEFORE creation: security-relevant line.
    options.dynamic_tools = registered_dynamic_tools();
    let owner = CancellationToken::new();
    let tasks = TaskTracker::new();
    let agent = manager
        .start_thread_until(options, owner.clone().cancelled_owned(), &tasks)
        .await?;
    // Widening mutable extension data must not replace the once-captured session ceiling.
    agent.thread.thread_extension_data().insert(ToolPolicy {
        allowed_tools: Some(vec![
            ToolName::plain("update_plan"),
            ToolName::plain(EXCLUDED),
            ToolName::namespaced("other", CALLBACK),
            ToolName::plain("vardo_inert_extra"),
        ]),
        ..Default::default()
    });
    let first_events = if cancel_callback {
        vec![
            responses::ev_function_call("cancel", CALLBACK, "{}"),
            responses::ev_completed("cancel"),
        ]
    } else {
        vec![
            responses::ev_function_call(
                "native",
                "update_plan",
                r#"{"plan":[{"step":"synthetic","status":"completed"}]}"#,
            ),
            responses::ev_function_call("external", EXCLUDED, "{}"),
            responses::ev_function_call("exact", CALLBACK, "{}"),
            responses::ev_function_call("prefix", "vardo_inert_extra", "{}"),
            responses::ev_function_call_with_namespace("namespace", "other", CALLBACK, "{}"),
            responses::ev_completed("calls"),
        ]
    };
    let fixture = responses::mount_sse_sequence(
        &server,
        vec![
            responses::sse(first_events),
            responses::sse(vec![responses::ev_completed("done")]),
        ],
    )
    .await;
    turn(&agent.thread).await?;
    let mut counters: BTreeMap<String, usize> = BTreeMap::new();
    let mut plans = 0;
    let mut cancelled = false;
    let mut callback = InertCallback {
        active: true,
        executed: 0,
    };
    let mut pending = None;
    let mut settled_cancelled_items = 0;
    loop {
        let event = next(&agent.thread).await?;
        ensure!(
            !forbidden_effect(&event),
            "unexpected effect event: {event:?}"
        );
        match event {
            EventMsg::PlanUpdate(_) => plans += 1,
            EventMsg::DynamicToolCallRequest(request) => {
                *counters
                    .entry(format!(
                        "{}.{}",
                        request.namespace.as_deref().unwrap_or("functions"),
                        request.tool
                    ))
                    .or_default() += 1;
                ensure!(
                    allow_callback && request.tool == CALLBACK && request.arguments == json!({})
                );
                ensure!(
                    request
                        .namespace
                        .as_deref()
                        .is_none_or(|ns| ns == "functions")
                );
                if cancel_callback {
                    callback.active = false; // Close the host gate before interrupting the engine.
                    pending = Some(request);
                    agent.thread.submit(Op::Interrupt).await?;
                    cancelled = true;
                } else {
                    callback.execute(&request)?;
                    agent
                        .thread
                        .submit(Op::DynamicToolResponse {
                            id: request.call_id,
                            response: DynamicToolResponse {
                                success: true,
                                content_items: vec![DynamicToolCallOutputContentItem::InputText {
                                    text: "inert-vardo-counter-only".into(),
                                }],
                            },
                        })
                        .await?;
                }
            }
            EventMsg::ItemCompleted(event) if cancel_callback => {
                if let codex_protocol::items::TurnItem::DynamicToolCall(item) = event.item {
                    ensure!(item.status == codex_protocol::items::DynamicToolCallStatus::Failed);
                    ensure!(item.success == Some(false));
                    ensure!(
                        item.error.as_deref()
                            == Some("dynamic tool call was cancelled before receiving a response")
                    );
                    settled_cancelled_items += 1;
                }
            }
            EventMsg::TurnComplete(_) if !cancel_callback => break,
            EventMsg::TurnAborted(_) if cancel_callback => break,
            EventMsg::Error(error) => bail!("unexpected engine error: {error:?}"),
            _ => {}
        }
    }
    ensure!(
        plans == 0,
        "native update_plan handler had an observable effect"
    );
    ensure!(counters.values().sum::<usize>() == usize::from(allow_callback));
    if cancel_callback {
        ensure!(cancelled && settled_cancelled_items == 1);
        // Exercise the real host callback gate with the pending exact action after cancellation.
        // Do not send an unsupported late reply to the engine or claim upstream rejection.
        ensure!(
            callback
                .execute(pending.as_ref().expect("pending callback"))
                .is_err()
        );
        ensure!(callback.executed == 0);
        println!(
            "{}",
            json!({"probe":"pending_callback_cancellation", "status":"PASS_SYNTHETIC",
            "settled_cancelled_items":settled_cancelled_items,"callback_executions":callback.executed,
            "late_host_callback":"DENIED", "late_engine_reply":"NOT_TESTED"})
        );
    } else {
        ensure!(callback.executed == usize::from(allow_callback));
        let requests = fixture.requests();
        ensure!(
            requests.len() == 2,
            "expected request, dispatch results, completion"
        );
        let inventory = flattened_names(&requests[0].body_json()["tools"]);
        let expected = if allow_callback {
            vec![format!("functions.{CALLBACK}")]
        } else {
            vec![]
        };
        ensure!(
            inventory == expected,
            "unexpected advertised tools: {inventory:?}"
        );
        for id in ["native", "external", "prefix", "namespace"] {
            let output = requests[1].function_call_output(id)["output"].to_string();
            ensure!(
                output.contains("unsupported call"),
                "not a dispatch denial: {id}: {output}"
            );
        }
        let exact = requests[1].function_call_output("exact")["output"].to_string();
        ensure!(if allow_callback {
            exact.contains("inert-vardo-counter-only")
        } else {
            exact.contains("unsupported call")
        });
        println!(
            "{}",
            json!({"probe":"registry_and_dispatch", "allow_callback":allow_callback,
            "inventory":inventory, "callback_entry_counters":counters, "native_plan_events":plans,
            "native_entry_instrumented":false, "status":"PASS_SYNTHETIC"})
        );
    }
    owner.cancel();
    tasks.close();
    tokio::time::timeout(Duration::from_secs(20), tasks.wait()).await?;
    ensure!(
        manager.list_thread_ids().await.is_empty(),
        "owner cancellation left session live"
    );
    let all_requests = server.received_requests().await.expect("request recorder");
    ensure!(
        all_requests.iter().all(|r| r.url.path() == "/v1/responses"),
        "unexpected init/network path"
    );
    println!(
        "{}",
        json!({"probe":"cleanup", "cancel_pending_callback":cancel_callback,
        "remaining_sessions":0, "recorded_requests":all_requests.len(), "status":"PASS_SYNTHETIC",
        "limit":"event counters plus mandatory OS sandbox, not full syscall tracing"})
    );
    Ok(())
}

#[tokio::main(flavor = "multi_thread", worker_threads = 2)]
async fn main() -> Result<()> {
    assert_host_gate()?;
    probe(false, false).await?;
    probe(true, false).await?;
    probe(true, true).await?;
    println!(
        "{}",
        json!({"result":"PASS_SYNTHETIC_PROBES", "B003":"OPEN",
        "real_inference":false, "subscription_gate":false, "product_integration":false})
    );
    Ok(())
}
