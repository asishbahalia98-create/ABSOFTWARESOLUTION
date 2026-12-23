import { useCallback, useEffect, useState } from "react";
import { Check, History, RefreshCw, X } from "lucide-react";

const API = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");
type Item = {
  id: string; approval_type: string; reference_no: string; summary: string;
  status: string; required_role_code: string; requested_at: string; requester_name: string;
  decision_maker?: string; decision_note?: string; action_path?: string; executed_at?: string;
};
type Event = { id: string; event_type: string; entity_type: string; occurred_at: string; actor_name?: string; details: Record<string, unknown> };
const labels: Record<string, string> = {
  material_purchase: "Purchase / GRN", stock_adjustment: "Stock adjustment",
  material_issue: "Material issue", production_return: "Production return",
  qa_rejection: "QA rejection", qa_rework: "QA rework",
  qa_scrap_disposal: "QA scrap disposal", dispatch: "Dispatch", user_creation: "User creation"
};
const newReference = () => "APR-" + new Date().getFullYear() + "-" + Date.now().toString().slice(-8);

export default function ApprovalWorkspace({ token }: { token: string }) {
  const [items, setItems] = useState<Item[]>([]);
  const [events, setEvents] = useState<Event[]>([]);
  const [tab, setTab] = useState("Approvals");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [approvalType, setApprovalType] = useState("material_issue");
  const [referenceNo, setReferenceNo] = useState(newReference());
  const [summary, setSummary] = useState("");
  const [entityType, setEntityType] = useState("workflow_record");
  const [authorityNames, setAuthorityNames] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setError("");
    try {
      const [a, h] = await Promise.all([
        fetch(API + "/api/v1/approvals", { headers: { Authorization: "Bearer " + token } }),
        fetch(API + "/api/v1/activity", { headers: { Authorization: "Bearer " + token } })
      ]);
      const aj = await a.json(), hj = await h.json();
      if (!a.ok) throw new Error(aj?.error?.message ?? "Approval list unavailable");
      setItems(aj.data ?? []);
      setEvents(h.ok ? hj.data ?? [] : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load workflow");
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const submit = async () => {
    setBusy("new");
    setError("");
    try {
      const r = await fetch(API + "/api/v1/approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ approvalType, referenceNo, summary, entityType })
      });
      const p = await r.json();
      if (!r.ok) throw new Error(p?.error?.message ?? "Approval request failed");
      setReferenceNo(newReference());
      setSummary("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Approval request failed");
    } finally {
      setBusy("");
    }
  };

  const decide = async (id: string, decision: "approved" | "rejected") => {
    const authorityName = (authorityNames[id] ?? "").trim();
    if (!authorityName) {
      setError("Approved By / Authority Name is required.");
      return;
    }
    const note = window.prompt("Decision note (optional):") ?? "";
    setBusy(id);
    setError("");
    try {
      const r = await fetch(API + "/api/v1/approvals/" + id + "/decision", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ decision, note: ("Authority: " + authorityName + (note ? " · " + note : "")).slice(0, 1000) })
      });
      const p = await r.json();
      if (!r.ok) throw new Error(p?.error?.message ?? "Decision failed");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Decision failed");
    } finally {
      setBusy("");
    }
  };

  const execute = async (id: string) => {
    setBusy(id);
    setError("");
    try {
      const r = await fetch(API + "/api/v1/approvals/" + id + "/execute", {
        method: "POST",
        headers: { Authorization: "Bearer " + token }
      });
      const p = await r.json();
      if (!r.ok) throw new Error(p?.error?.message ?? "Approved transaction could not be posted");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Execution failed");
    } finally {
      setBusy("");
    }
  };

  const pending = items.filter(x => x.status === "pending").length;

  return (
    <div className="workspace-panel approval-workspace">
      <div className="workspace-toolbar">
        <div>
          <b>Manufacturing workflow approvals</b>
          <small style={{ display: "block", color: "#8793a5", marginTop: 4 }}>Company-scoped decisions with date, time and user history</small>
        </div>
        <div className="workspace-actions">
          <button className="outline-btn" onClick={() => void load()}><RefreshCw size={15} /> Refresh</button>
        </div>
      </div>

      {error && <div className="workspace-alert error">{error}</div>}

      <div className="approval-summary">
        <div><small>Pending approvals</small><strong>{pending}</strong></div>
        <div><small>Approved</small><strong>{items.filter(x => x.status === "approved").length}</strong></div>
        <div><small>Rejected</small><strong>{items.filter(x => x.status === "rejected").length}</strong></div>
        <div><small>Total requests</small><strong>{items.length}</strong></div>
      </div>

      <div className="workspace-form approval-create">
        <h3>Submit approval request</h3>
        <div className="form-grid">
          <label className="workspace-field">
            <span>Activity</span>
            <select value={approvalType} onChange={e => setApprovalType(e.target.value)}>
              {Object.entries(labels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <label className="workspace-field">
            <span>Reference number · Auto generated</span>
            <input readOnly value={referenceNo} />
          </label>
          <label className="workspace-field">
            <span>Entity type</span>
            <input value={entityType} onChange={e => setEntityType(e.target.value)} maxLength={80} />
          </label>
          <label className="workspace-field" style={{ gridColumn: "1 / -1" }}>
            <span>Request summary</span>
            <input value={summary} onChange={e => setSummary(e.target.value)} placeholder="What needs approval?" />
          </label>
        </div>
        <button className="primary-btn" disabled={!!busy || !summary.trim()} onClick={() => void submit()}>
          {busy === "new" ? "Submitting…" : "Submit for approval"}
        </button>
      </div>

      <div className="workspace-tabs">
        {["Approvals", "Activity History"].map(x =>
          <button key={x} className={tab === x ? "active" : ""} onClick={() => setTab(x)}>{x}</button>
        )}
      </div>

      {tab === "Approvals" ? (
        <div className="approval-list">
          {items.map(x => {
            const authority = x.decision_note?.match(/Authority: ([^·]+)/)?.[1]?.trim() ?? x.decision_maker ?? "—";
            const note = x.decision_note?.replace(/^Authority: [^·]+(?: · )?/, "") || "No note";
            return (
              <article className="approval-card" key={x.id}>
                <div className="approval-card-top">
                  <span className={"approval-status " + x.status}>{x.status}</span>
                  <small>{new Date(x.requested_at).toLocaleString("en-IN")}</small>
                </div>
                <h3>{labels[x.approval_type] ?? x.approval_type} · {x.reference_no}</h3>
                <p>{x.summary}</p>
                <div className="approval-meta">
                  Requested by <b>{x.requester_name}</b> · Approver role <b>{x.required_role_code.replaceAll("_", " ")}</b>
                </div>

                {x.status === "pending" ? (
                  <>
                    <div className="form-grid">
                      <label className="workspace-field">
                        <span>Approved By / Authority Name</span>
                        <input
                          required
                          value={authorityNames[x.id] ?? ""}
                          onChange={e => setAuthorityNames(v => ({ ...v, [x.id]: e.target.value }))}
                          placeholder="Enter approving authority name"
                        />
                      </label>
                    </div>
                    <div className="approval-actions">
                      <button disabled={!!busy || !authorityNames[x.id]?.trim()} className="primary-btn" onClick={() => void decide(x.id, "approved")}>
                        <Check size={15} /> Approve
                      </button>
                      <button disabled={!!busy || !authorityNames[x.id]?.trim()} className="remove-line" onClick={() => void decide(x.id, "rejected")}>
                        <X size={15} /> Reject
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="approval-meta">
                      Approved by / Authority: {authority} · {note}
                      {x.executed_at ? " · Executed " + new Date(x.executed_at).toLocaleString("en-IN") : ""}
                    </div>
                    {x.status === "approved" && x.action_path && !x.executed_at && (
                      <div className="approval-actions">
                        <button disabled={!!busy} className="primary-btn" onClick={() => void execute(x.id)}>
                          {busy === x.id ? "Posting…" : "Execute approved transaction"}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </article>
            );
          })}
          {!items.length && <div className="workspace-empty">No approval requests yet. Approval requests appear here after they are submitted by a department.</div>}
        </div>
      ) : (
        <div className="approval-list">
          {events.map(x => (
            <article className="activity-card" key={x.id}>
              <History size={16} />
              <div>
                <b>{x.event_type.replaceAll(".", " · ")}</b>
                <p>{x.entity_type} · {x.actor_name ?? "System"} · {new Date(x.occurred_at).toLocaleString("en-IN")}</p>
                <small>{JSON.stringify(x.details)}</small>
              </div>
            </article>
          ))}
          {!events.length && <div className="workspace-empty">No activity events have been recorded yet.</div>}
        </div>
      )}
    </div>
  );
}
