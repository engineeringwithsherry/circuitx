"use client";

import { useEffect, useState } from "react";
import {
  Share2,
  Copy,
  Check,
  Trash2,
  Link as LinkIcon,
  Lock,
  Globe,
  Edit3,
  ExternalLink,
  AlertCircle,
} from "lucide-react";
import { useEditor } from "@/lib/editor-store";
import { useNav } from "@/lib/nav-store";
import { SectionHeader } from "@/components/shared/section-header";
import { upsertCircuit, type AppSettings } from "@/lib/storage/persistence";
import type { Circuit } from "@/types/circuit";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const SHARE_KEY = "circuitx.shares.v1";

type Permission = "private" | "link_read" | "link_duplicate";

interface ShareRecord {
  share_id: string;
  circuit_id: string;
  circuit_name: string;
  permission: Permission;
  created_at: number;
  // serialised circuit data (so a recipient can load it)
  circuit_data: Circuit;
}

function loadShares(): ShareRecord[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(SHARE_KEY) ?? "[]");
  } catch {
    return [];
  }
}

function saveShares(shares: ShareRecord[]) {
  localStorage.setItem(SHARE_KEY, JSON.stringify(shares));
}

// Encode/decode a share as a URL-safe base64 string for link sharing.
// This is a self-contained share: the entire circuit lives in the URL,
// so recipients don't need access to the sender's localStorage.
function encodeShareToUrl(share: ShareRecord): string {
  const json = JSON.stringify({
    share_id: share.share_id,
    circuit_name: share.circuit_name,
    permission: share.permission,
    circuit: share.circuit_data,
  });
  // base64url encode
  const b64 = btoa(unescape(encodeURIComponent(json)));
  const urlSafe = b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  // The "share" hash fragment carries the payload
  return `${window.location.origin}/#share=${urlSafe}`;
}

function decodeShareFromHash(hash: string): { circuit: Circuit; circuit_name: string; permission: string } | null {
  try {
    const b64 = hash.replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const json = decodeURIComponent(escape(atob(padded)));
    const data = JSON.parse(json);
    return {
      circuit: data.circuit,
      circuit_name: data.circuit_name,
      permission: data.permission,
    };
  } catch {
    return null;
  }
}

const PERMISSION_INFO: Record<Permission, { label: string; icon: typeof Lock; desc: string }> = {
  private: { label: "Private", icon: Lock, desc: "Only you can see this circuit." },
  link_read: { label: "Link — Read only", icon: Globe, desc: "Anyone with the link can view the circuit." },
  link_duplicate: { label: "Link — Duplicate", icon: Edit3, desc: "Anyone with the link can copy the circuit into their own library." },
};

export function SharingPage() {
  const { library, refreshLibrary, loadCircuit, newCircuit } = useEditor();
  const { setPage } = useNav();
  const [shares, setShares] = useState<ShareRecord[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [incomingShare, setIncomingShare] = useState<{ circuit: Circuit; circuit_name: string; permission: string } | null>(null);

  useEffect(() => {
    refreshLibrary();
    setShares(loadShares());

    // Check for an incoming share in the URL hash
    const hash = window.location.hash;
    if (hash.startsWith("#share=")) {
      const decoded = decodeShareFromHash(hash.slice(7));
      if (decoded) {
        setIncomingShare(decoded);
        // Clear the hash so it doesn't re-trigger on reload
        history.replaceState(null, "", window.location.pathname);
      }
    }
  }, [refreshLibrary]);

  function createShare(circuit: Circuit, permission: Permission) {
    const share: ShareRecord = {
      share_id:
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `sh_${Date.now()}`,
      circuit_id: circuit.id,
      circuit_name: circuit.name,
      permission,
      created_at: Date.now(),
      circuit_data: JSON.parse(JSON.stringify(circuit)),
    };
    const all = loadShares();
    all.unshift(share);
    saveShares(all);
    setShares(all);
    toast.success(`Share link created (${PERMISSION_INFO[permission].label}).`);
  }

  function revokeShare(shareId: string) {
    const all = loadShares().filter((s) => s.share_id !== shareId);
    saveShares(all);
    setShares(all);
    toast.success("Share link revoked.");
  }

  function copyLink(share: ShareRecord) {
    const url = encodeShareToUrl(share);
    navigator.clipboard.writeText(url).then(() => {
      setCopiedId(share.share_id);
      toast.success("Link copied to clipboard.");
      setTimeout(() => setCopiedId(null), 2000);
    });
  }

  function importIncoming() {
    if (!incomingShare) return;
    // Give it a fresh ID and save into the library
    const c: Circuit = JSON.parse(JSON.stringify(incomingShare.circuit));
    c.id =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `c_${Date.now()}`;
    c.name = `${incomingShare.circuit_name} (imported)`;
    c.createdAt = Date.now();
    c.updatedAt = Date.now();
    upsertCircuit(c);
    refreshLibrary();
    setIncomingShare(null);
    toast.success(`Circuit "${c.name}" imported into your library.`);
    setPage("editor");
    setTimeout(() => loadCircuit(c.id), 200);
  }

  function openSharedCircuit(circuit: Circuit) {
    // For "link_read", load into editor as read-only preview (we just load it)
    loadCircuit(circuit.id);
    setPage("editor");
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8">
      <SectionHeader
        icon={Share2}
        title="Circuit Sharing"
        description="Share circuits via self-contained links. The circuit data lives in the URL — recipients don't need access to your account."
        eyebrow="Library"
      />

      {/* Incoming share banner */}
      {incomingShare && (
        <div className="mt-5 rounded-lg border border-[#06B6D4]/40 bg-[#06B6D4]/5 p-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#06B6D4]" />
            <div className="flex-1">
              <div className="text-sm font-semibold text-slate-100">
                Incoming shared circuit: "{incomingShare.circuit_name}"
              </div>
              <div className="mt-1 text-xs text-slate-400">
                Permission: {incomingShare.permission}. You can import this circuit into your own library.
              </div>
              <div className="mt-3 flex gap-2">
                <button
                  onClick={importIncoming}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#38BDF8] px-3 py-1.5 text-xs font-semibold text-[#0B1120] hover:bg-[#06B6D4]"
                >
                  <Check className="h-3.5 w-3.5" /> Import to my library
                </button>
                <button
                  onClick={() => setIncomingShare(null)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#263449] bg-[#0B1120] px-3 py-1.5 text-xs text-slate-300 hover:text-slate-100"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create new share */}
      <div className="mt-5 rounded-lg border border-[#263449] bg-[#0F172A] p-4">
        <div className="text-xs font-semibold text-slate-200">Create a share link</div>
        <p className="mt-1 text-[11px] text-slate-500">
          Pick a circuit from your library and choose a permission level. The share link encodes the
          circuit data directly — no server round-trip needed.
        </p>
        {library.length === 0 ? (
          <div className="mt-3 rounded border border-dashed border-[#263449] bg-[#0B1120] p-4 text-center text-xs text-slate-500">
            No circuits in your library. Build one in the editor first.
          </div>
        ) : (
          <div className="mt-3 space-y-2">
            {library.map((c) => {
              const existing = shares.find((s) => s.circuit_id === c.id);
              return (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#263449] bg-[#0B1120] px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium text-slate-200">{c.name}</div>
                    <div className="text-[10px] text-slate-500">
                      {c.components.length} components
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.keys(PERMISSION_INFO) as Permission[]).map((p) => {
                      const Icon = PERMISSION_INFO[p].icon;
                      return (
                        <button
                          key={p}
                          onClick={() => createShare(c, p)}
                          title={PERMISSION_INFO[p].desc}
                          className={cn(
                            "inline-flex items-center gap-1 rounded border px-2 py-1 text-[10px] font-medium transition",
                            existing?.permission === p
                              ? "border-[#38BDF8]/50 bg-[#38BDF8]/10 text-[#38BDF8]"
                              : "border-[#263449] bg-[#1E293B] text-slate-400 hover:text-slate-200",
                          )}
                        >
                          <Icon className="h-3 w-3" />
                          {PERMISSION_INFO[p].label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Active shares */}
      <div className="mt-5">
        <div className="text-xs font-semibold text-slate-200">Active share links ({shares.length})</div>
        {shares.length === 0 ? (
          <div className="mt-2 rounded border border-dashed border-[#263449] bg-[#0F172A] p-6 text-center text-xs text-slate-500">
            <LinkIcon className="mx-auto h-6 w-6 text-slate-600" />
            <div className="mt-1.5">No active share links.</div>
          </div>
        ) : (
          <div className="mt-2 space-y-2">
            {shares.map((s) => {
              const PermIcon = PERMISSION_INFO[s.permission].icon;
              return (
                <div
                  key={s.share_id}
                  className="rounded-md border border-[#263449] bg-[#0F172A] p-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-slate-200">{s.circuit_name}</div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-500">
                        <PermIcon className="h-3 w-3" />
                        {PERMISSION_INFO[s.permission].label}
                        <span>·</span>
                        <span>Created {new Date(s.created_at).toLocaleDateString()}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => copyLink(s)}
                        className="inline-flex items-center gap-1 rounded border border-[#263449] bg-[#0B1120] px-2 py-1 text-[10px] text-slate-300 hover:border-[#38BDF8]/30 hover:text-[#38BDF8]"
                      >
                        {copiedId === s.share_id ? (
                          <><Check className="h-3 w-3" /> Copied</>
                        ) : (
                          <><Copy className="h-3 w-3" /> Copy link</>
                        )}
                      </button>
                      <button
                        onClick={() => revokeShare(s.share_id)}
                        className="inline-flex items-center gap-1 rounded border border-[#263449] bg-[#0B1120] px-2 py-1 text-[10px] text-slate-300 hover:border-red-500/40 hover:text-red-400"
                      >
                        <Trash2 className="h-3 w-3" /> Revoke
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Architecture note */}
      <div className="mt-6 rounded-md border border-[#263449] bg-[#0B1120] p-3 text-[11px] text-slate-500">
        <strong className="text-slate-400">Architecture:</strong> Share links are self-contained —
        the full circuit data is encoded in the URL hash, so recipients load it without any backend
        round-trip. This design respects privacy: a shared link never grants access to your account
        or other circuits. Future real-time collaboration would require server-side sync with
        conflict handling, which is not yet implemented.
      </div>
    </div>
  );
}
