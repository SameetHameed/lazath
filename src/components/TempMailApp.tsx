"use client";

import QRCode from "qrcode";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  formatBytes,
  formatMessageTime,
  formatRelativeTime,
  senderLabel,
} from "@/lib/format";
import { mailProvider, toUserMessage } from "@/lib/mail";
import type { MailMessage, MailMessageSummary } from "@/lib/mail";
import {
  destroyMailbox,
  ensureMailbox,
  replaceMailbox,
  validateLocalPart,
  type MailboxSession,
} from "@/lib/mailbox-session";

const POLL_MS = 5000;

type View = "inbox" | "message";

const NAV = [
  { href: "#mailbox", label: "Mailbox" },
  { href: "#how", label: "How it works" },
  { href: "#features", label: "Features" },
  { href: "#faq", label: "FAQ" },
];

const STEPS = [
  {
    number: "01",
    title: "Get an address",
    text: "Open Lazath and a fresh temporary inbox is created for you in a few seconds.",
  },
  {
    number: "02",
    title: "Use it anywhere",
    text: "Copy the address or scan the QR code, then paste it into any sign-up form.",
  },
  {
    number: "03",
    title: "Read the mail",
    text: "Incoming messages appear in the inbox automatically. Open, download, or delete them.",
  },
];

const FEATURES = [
  {
    title: "Instant inbox",
    text: "No account, no password, and no waiting. Your address is ready as soon as the page loads.",
    icon: "bolt",
  },
  {
    title: "Copy and QR",
    text: "Copy the address in one tap, or scan the QR code to move it onto a phone.",
    icon: "qr",
  },
  {
    title: "Live updates",
    text: "The inbox checks for new mail every 5 seconds, so verification codes show up quickly.",
    icon: "live",
  },
  {
    title: "Custom name",
    text: "Change the part before the @ sign when you want an address that is easier to remember.",
    icon: "edit",
  },
  {
    title: "Safe reading",
    text: "HTML mail opens in a locked viewer, so scripts inside a message cannot run.",
    icon: "shield",
  },
  {
    title: "Clean reload",
    text: "Refreshing the page deletes the old mailbox and gives you a brand new address.",
    icon: "refresh",
  },
] as const;

const FAQS = [
  {
    q: "Do I need to sign up?",
    a: "No. Lazath creates a temporary address as soon as you open the page.",
  },
  {
    q: "Can I send email from this inbox?",
    a: "This demo is for receiving mail only. Use it for sign-ups, codes, and one-time messages.",
  },
  {
    q: "How long does the address stay active?",
    a: "Keep this tab open while you wait for mail. Reloading the page creates a new address.",
  },
  {
    q: "Will my real Gmail stay private?",
    a: "Yes. You share the temporary address, so websites never need your personal inbox.",
  },
];

const TRUST = [
  { label: "No sign-up", text: "Inbox is ready on load" },
  { label: "Private by default", text: "Your Gmail stays hidden" },
  { label: "Live inbox", text: "Checks every 5 seconds" },
];

function wrapEmailHtml(html: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>
    html,body{margin:0;padding:0;background:#ffffff;color:#0F172A;font-family:Georgia,serif;line-height:1.5;}
    body{padding:16px;word-wrap:break-word;}
    img{max-width:100%;height:auto;}
    a{color:#0F172A;}
  </style></head><body>${html}</body></html>`;
}

function Icon({ name, className = "h-5 w-5" }: { name: string; className?: string }) {
  const common = {
    className,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  switch (name) {
    case "copy":
      return (
        <svg {...common}>
          <rect x="9" y="9" width="11" height="11" rx="2" />
          <path d="M5 15V5a2 2 0 0 1 2-2h10" />
        </svg>
      );
    case "refresh":
      return (
        <svg {...common}>
          <path d="M20 12a8 8 0 1 1-2.2-5.5" />
          <path d="M20 4v5h-5" />
        </svg>
      );
    case "edit":
      return (
        <svg {...common}>
          <path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3Z" />
          <path d="M13 6.5 16.5 10" />
        </svg>
      );
    case "trash":
      return (
        <svg {...common}>
          <path d="M4 7h16" />
          <path d="M9 7V5h6v2" />
          <path d="M7 7l1 13h8l1-13" />
        </svg>
      );
    case "qr":
      return (
        <svg {...common}>
          <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z" />
          <path d="M14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z" />
        </svg>
      );
    case "bolt":
      return (
        <svg {...common}>
          <path d="M13 3 5 14h7l-1 7 8-11h-7l1-7Z" />
        </svg>
      );
    case "live":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3" />
          <path d="M5 12a7 7 0 0 1 7-7M19 12a7 7 0 0 1-7 7" />
        </svg>
      );
    case "shield":
      return (
        <svg {...common}>
          <path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6l-7-3Z" />
        </svg>
      );
    case "search":
      return (
        <svg {...common}>
          <circle cx="11" cy="11" r="6" />
          <path d="m20 20-3.5-3.5" />
        </svg>
      );
    case "mail":
      return (
        <svg {...common}>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="m4 7 8 6 8-6" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8" />
        </svg>
      );
  }
}

function initials(name: string, address: string): string {
  const source = (name || address || "?").trim();
  return source.slice(0, 1).toUpperCase();
}

export default function TempMailApp() {
  const [session, setSession] = useState<MailboxSession | null>(null);
  const [messages, setMessages] = useState<MailMessageSummary[]>([]);
  const [selected, setSelected] = useState<MailMessage | null>(null);
  const [view, setView] = useState<View>("inbox");
  const [booting, setBooting] = useState(true);
  const [inboxLoading, setInboxLoading] = useState(false);
  const [messageLoading, setMessageLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [qrUrl, setQrUrl] = useState<string>("");
  const [changeOpen, setChangeOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [customName, setCustomName] = useState("");
  const [customError, setCustomError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [lastChecked, setLastChecked] = useState<string>("");
  const pollLock = useRef(false);

  const unreadCount = useMemo(
    () => messages.filter((message) => !message.seen).length,
    [messages],
  );

  const visibleMessages = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) {
      return messages;
    }
    return messages.filter((message) => {
      const haystack = `${message.from.name} ${message.from.address} ${message.subject} ${message.intro}`.toLowerCase();
      return haystack.includes(needle);
    });
  }, [messages, query]);

  const domain = session?.account.address.split("@")[1] ?? "";

  const loadInbox = useCallback(async (token: string, silent = false) => {
    if (pollLock.current) {
      return;
    }
    pollLock.current = true;
    if (!silent) {
      setInboxLoading(true);
    }
    try {
      const next = await mailProvider.listMessages(token);
      setMessages(next);
      setLastChecked(new Date().toISOString());
      setError(null);
    } catch (err) {
      setError(toUserMessage(err));
    } finally {
      pollLock.current = false;
      if (!silent) {
        setInboxLoading(false);
      }
    }
  }, []);

  const start = useCallback(async () => {
    setBooting(true);
    try {
      const next = await ensureMailbox();
      setSession(next);
      setError(null);
      await loadInbox(next.token);
    } catch (err) {
      setSession(null);
      setError(toUserMessage(err));
    } finally {
      setBooting(false);
    }
  }, [loadInbox]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const next = await ensureMailbox();
        if (cancelled) {
          return;
        }
        setSession(next);
        setError(null);
        await loadInbox(next.token);
      } catch (err) {
        if (!cancelled) {
          setSession(null);
          setError(toUserMessage(err));
        }
      } finally {
        if (!cancelled) {
          setBooting(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadInbox]);

  useEffect(() => {
    if (!session) {
      return;
    }
    const timer = window.setInterval(() => {
      void loadInbox(session.token, true);
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [loadInbox, session]);

  useEffect(() => {
    const address = session?.account.address;
    if (!address) {
      return;
    }
    let cancelled = false;
    void QRCode.toDataURL(address, {
      margin: 1,
      width: 220,
      color: { dark: "#0F172A", light: "#FFFFFF" },
    }).then((url) => {
      if (!cancelled) {
        setQrUrl(url);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [session?.account.address]);

  useEffect(() => {
    if (!notice) {
      return;
    }
    const timer = window.setTimeout(() => setNotice(null), 2800);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setChangeOpen(false);
        setConfirmDelete(false);
        setMenuOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function copyAddress() {
    if (!session) {
      return;
    }
    const value = session.account.address;
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("clipboard unavailable");
      }
      await navigator.clipboard.writeText(value);
    } catch {
      const input = document.createElement("textarea");
      input.value = value;
      input.setAttribute("readonly", "");
      input.style.position = "fixed";
      input.style.left = "-9999px";
      document.body.appendChild(input);
      input.select();
      const copiedOk = document.execCommand("copy");
      document.body.removeChild(input);
      if (!copiedOk) {
        setError("Could not copy the address. Select it and copy manually.");
        return;
      }
    }
    setError(null);
    setCopied(true);
    setNotice("Address copied.");
    window.setTimeout(() => setCopied(false), 1800);
  }

  async function refreshInbox() {
    if (!session) {
      return;
    }
    await loadInbox(session.token);
    setNotice("Inbox refreshed.");
  }

  async function openMessage(id: string) {
    if (!session) {
      return;
    }
    setView("message");
    setMessageLoading(true);
    setError(null);
    try {
      const message = await mailProvider.getMessage(id, session.token);
      if (!message.seen) {
        await mailProvider.markMessageSeen(id, session.token);
        message.seen = true;
        setMessages((current) =>
          current.map((item) => (item.id === id ? { ...item, seen: true } : item)),
        );
      }
      setSelected(message);
    } catch (err) {
      setError(toUserMessage(err));
      setView("inbox");
    } finally {
      setMessageLoading(false);
    }
  }

  async function removeMessage(id: string) {
    if (!session) {
      return;
    }
    setBusy(true);
    try {
      await mailProvider.deleteMessage(id, session.token);
      setMessages((current) => current.filter((item) => item.id !== id));
      if (selected?.id === id) {
        setSelected(null);
        setView("inbox");
      }
      setNotice("Message deleted.");
    } catch (err) {
      setError(toUserMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function downloadAttachment(attachmentId: string, filename: string, contentType: string) {
    if (!session || !selected) {
      return;
    }
    setBusy(true);
    try {
      const blob = await mailProvider.downloadAttachment(
        selected.id,
        attachmentId,
        session.token,
      );
      const file = blob.type ? blob : new Blob([blob], { type: contentType });
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(toUserMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function changeAddress() {
    const problem = validateLocalPart(customName);
    if (problem) {
      setCustomError(problem);
      return;
    }
    setBusy(true);
    setCustomError(null);
    try {
      const next = await replaceMailbox(customName);
      setSession(next);
      setMessages([]);
      setSelected(null);
      setView("inbox");
      setChangeOpen(false);
      setCustomName("");
      setQuery("");
      setNotice("New address is ready.");
      await loadInbox(next.token);
    } catch (err) {
      setCustomError(toUserMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function deleteMailbox() {
    setBusy(true);
    try {
      await destroyMailbox();
      setSession(null);
      setMessages([]);
      setSelected(null);
      setView("inbox");
      setConfirmDelete(false);
      const next = await replaceMailbox();
      setSession(next);
      setQuery("");
      setNotice("Old address deleted. A new one is ready.");
      await loadInbox(next.token);
    } catch (err) {
      setError(toUserMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-full bg-white text-[#0F172A]">
      <header className="sticky top-0 z-30 border-b border-[#D7EEF8]/80 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <a href="#top" className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#6EC1E4] text-[#0F172A] shadow-[0_8px_20px_rgba(110,193,228,0.45)]">
              <Icon name="mail" className="h-5 w-5" />
            </div>
            <div>
              <p className="text-lg font-semibold tracking-tight">Lazath Temp Email</p>
              <p className="hidden text-sm text-slate-600 sm:block">A fresh inbox for quick sign-ups</p>
            </div>
          </a>
          <nav className="hidden items-center gap-6 text-sm font-medium md:flex">
            {NAV.map((item) => (
              <a key={item.href} href={item.href} className="text-slate-600 transition hover:text-[#0F172A]">
                {item.label}
              </a>
            ))}
            <a
              href="#mailbox"
              className="rounded-xl bg-[#6EC1E4] px-4 py-2 font-semibold text-[#0F172A] shadow-sm transition hover:bg-[#5BB4D8]"
            >
              Open inbox
            </a>
          </nav>
          <button
            type="button"
            className="rounded-xl border border-[#D7EEF8] px-3 py-2 text-sm font-semibold md:hidden"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
          >
            {menuOpen ? "Close" : "Menu"}
          </button>
        </div>
        {menuOpen ? (
          <div className="border-t border-[#E8F6FC] px-4 py-3 md:hidden">
            <div className="flex flex-col gap-3 text-sm font-medium">
              {NAV.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className="rounded-xl px-2 py-2 text-slate-700 hover:bg-[#F4FBFE]"
                >
                  {item.label}
                </a>
              ))}
            </div>
          </div>
        ) : null}
      </header>

      <section id="top" className="relative overflow-hidden bg-[linear-gradient(180deg,#F4FBFE_0%,#FFFFFF_78%)]">
        <div className="lazath-grid pointer-events-none absolute inset-0 opacity-70" />
        <div className="relative mx-auto grid w-full max-w-6xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:py-16">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-[#D7EEF8] bg-white px-3 py-1 text-sm font-medium text-slate-600 shadow-sm">
              <span className="lazath-live h-2 w-2 rounded-full bg-[#6EC1E4]" />
              Temporary email, ready in seconds
            </div>
            <h1 className="mt-4 max-w-xl text-4xl font-semibold tracking-tight sm:text-5xl">
              A clean inbox for the moments you do not want to share Gmail.
            </h1>
            <p className="mt-4 max-w-xl text-base leading-7 text-slate-600">
              Lazath gives you a disposable address, a live inbox, and a simple way to catch
              verification mail. Use it for demos, sign-ups, and one-time codes.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a
                href="#mailbox"
                className="rounded-xl bg-[#6EC1E4] px-5 py-3 text-sm font-semibold text-[#0F172A] shadow-[0_10px_24px_rgba(110,193,228,0.35)] transition hover:bg-[#5BB4D8]"
              >
                Use my address
              </a>
              <button
                type="button"
                onClick={() => void copyAddress()}
                disabled={!session}
                className="rounded-xl border border-[#B9E0F1] bg-white px-5 py-3 text-sm font-semibold text-[#0F172A] transition hover:bg-[#F4FBFE] disabled:opacity-60"
              >
                {copied ? "Copied" : "Copy address"}
              </button>
            </div>
            <div className="mt-8 grid gap-3 sm:grid-cols-3">
              {TRUST.map((item) => (
                <div key={item.label} className="rounded-2xl border border-[#D7EEF8] bg-white/80 px-4 py-3">
                  <p className="text-sm font-semibold">{item.label}</p>
                  <p className="mt-1 text-xs text-slate-500">{item.text}</p>
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-[28px] border border-[#D7EEF8] bg-white p-5 shadow-[0_24px_60px_rgba(15,23,42,0.10)]">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-medium text-slate-500">Ready right now</p>
              <span className="inline-flex items-center gap-2 rounded-full bg-[#F4FBFE] px-3 py-1 text-xs font-semibold text-[#0F172A]">
                <span className="lazath-live h-2 w-2 rounded-full bg-[#3A8FB3]" />
                Listening
              </span>
            </div>
            <button
              type="button"
              onClick={() => void copyAddress()}
              disabled={!session}
              className="mt-3 w-full rounded-2xl bg-[#F4FBFE] px-4 py-3 text-left transition hover:bg-[#E8F6FC] disabled:opacity-70"
            >
              <p className="break-all text-lg font-semibold">
                {session?.account.address ?? "Creating your temporary address…"}
              </p>
              <p className="mt-1 text-xs text-slate-500">Tap the address to copy</p>
            </button>
            <div className="mt-4 grid grid-cols-3 gap-3 text-center">
              <div className="rounded-2xl bg-[#F4FBFE] px-3 py-3">
                <p className="text-lg font-semibold">{messages.length}</p>
                <p className="text-xs text-slate-500">Messages</p>
              </div>
              <div className="rounded-2xl bg-[#F4FBFE] px-3 py-3">
                <p className="text-lg font-semibold">{unreadCount}</p>
                <p className="text-xs text-slate-500">Unread</p>
              </div>
              <div className="rounded-2xl bg-[#F4FBFE] px-3 py-3">
                <p className="text-lg font-semibold">5s</p>
                <p className="text-xs text-slate-500">Refresh</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="mailbox" className="mx-auto w-full max-w-6xl scroll-mt-24 px-4 py-8 sm:px-6">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">Mailbox</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight">Your temporary inbox</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
              Copy the address, wait for mail, then open any message. The inbox stays in this browser tab.
            </p>
          </div>
          {lastChecked ? (
            <p className="text-sm text-slate-500">Last checked {formatRelativeTime(lastChecked)}</p>
          ) : null}
        </div>

        <div className="mb-6 rounded-[28px] border border-[#D7EEF8] bg-white p-4 shadow-[0_12px_40px_rgba(15,23,42,0.06)] sm:p-5">
          {booting ? (
            <div className="h-16 animate-pulse rounded-2xl bg-[#E8F6FC]" />
          ) : session ? (
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <button
                type="button"
                onClick={() => void copyAddress()}
                className="min-w-0 rounded-2xl bg-[#F4FBFE] px-4 py-3 text-left transition hover:bg-[#E8F6FC]"
              >
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Your address</p>
                <p className="mt-1 break-all text-lg font-semibold">{session.account.address}</p>
              </button>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void copyAddress()}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#6EC1E4] px-4 py-2 text-sm font-semibold text-[#0F172A] hover:bg-[#5BB4D8]"
                >
                  <Icon name="copy" className="h-4 w-4" />
                  {copied ? "Copied" : "Copy"}
                </button>
                <button
                  type="button"
                  onClick={() => void refreshInbox()}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#6EC1E4] px-4 py-2 text-sm font-semibold text-[#0F172A] hover:bg-[#5BB4D8]"
                >
                  <Icon name="refresh" className="h-4 w-4" />
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setChangeOpen(true);
                    setCustomError(null);
                  }}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#B9E0F1] px-4 py-2 text-sm font-semibold text-[#0F172A] hover:bg-[#F4FBFE]"
                >
                  <Icon name="edit" className="h-4 w-4" />
                  Change address
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  disabled={busy}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#F1C9C9] px-4 py-2 text-sm font-semibold text-[#0F172A] hover:bg-[#FFF5F5] disabled:opacity-60"
                >
                  <Icon name="trash" className="h-4 w-4" />
                  Delete
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl bg-[#FFF7F7] p-4 text-sm text-[#0F172A]">
              <p>No mailbox is active yet.</p>
              <button
                type="button"
                onClick={() => void start()}
                className="mt-3 rounded-xl bg-[#6EC1E4] px-4 py-2 text-sm font-semibold text-[#0F172A]"
              >
                Try again
              </button>
            </div>
          )}
        </div>

        <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
          <section className="min-w-0 rounded-[28px] border border-[#D7EEF8] bg-white p-5 shadow-[0_12px_40px_rgba(15,23,42,0.06)]">
            <p className="text-sm font-medium uppercase tracking-[0.16em] text-slate-500">Scan to copy</p>
            <div className="mt-4 flex flex-col items-center rounded-2xl border border-dashed border-[#B9E0F1] bg-[#F8FCFE] p-4">
              {qrUrl ? (
                // QR is a generated data URL, so a plain img is the right fit here.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={qrUrl} alt="QR code for this email address" className="h-44 w-44" />
              ) : (
                <div className="h-44 w-44 animate-pulse rounded-xl bg-[#E8F6FC]" />
              )}
              <p className="mt-3 text-center text-sm text-slate-600">
                Scan this code to copy the address onto a phone.
              </p>
            </div>
            <div className="mt-4 space-y-3 text-sm text-slate-600">
              <p>Keep this tab open while you wait for a verification code.</p>
              <p>Reloading the page creates a brand new address.</p>
            </div>
          </section>

          <section className="min-h-[520px] min-w-0 rounded-[28px] border border-[#D7EEF8] bg-white shadow-[0_12px_40px_rgba(15,23,42,0.06)]">
            <div className="flex flex-col gap-3 border-b border-[#E8F6FC] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-xl font-semibold">
                  {view === "message" ? "Message" : "Inbox"}
                </h3>
                <p className="text-sm text-slate-600">
                  {view === "inbox"
                    ? `${messages.length} message${messages.length === 1 ? "" : "s"}`
                    : "Opened mail stays in this temporary inbox"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {unreadCount > 0 && view === "inbox" ? (
                  <span className="rounded-full bg-[#6EC1E4] px-3 py-1 text-sm font-semibold text-[#0F172A]">
                    {unreadCount} unread
                  </span>
                ) : null}
                {view === "inbox" ? (
                  <label className="relative block min-w-[180px] flex-1 sm:flex-none">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                      <Icon name="search" className="h-4 w-4" />
                    </span>
                    <input
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder="Search mail"
                      className="w-full rounded-xl border border-[#D7EEF8] bg-[#F8FCFE] py-2 pl-9 pr-3 text-sm outline-none focus:border-[#6EC1E4]"
                    />
                  </label>
                ) : null}
              </div>
            </div>

            {error ? (
              <div className="mx-5 mt-4 rounded-2xl border border-[#F1C9C9] bg-[#FFF7F7] px-4 py-3 text-sm">
                {error}
              </div>
            ) : null}
            {notice ? (
              <div className="mx-5 mt-4 rounded-2xl border border-[#B9E0F1] bg-[#F4FBFE] px-4 py-3 text-sm">
                {notice}
              </div>
            ) : null}

            {view === "inbox" ? (
              <div className="p-3 sm:p-4">
                {booting || (inboxLoading && messages.length === 0) ? (
                  <div className="space-y-3 p-2">
                    <div className="h-16 animate-pulse rounded-2xl bg-[#E8F6FC]" />
                    <div className="h-16 animate-pulse rounded-2xl bg-[#E8F6FC]" />
                    <div className="h-16 animate-pulse rounded-2xl bg-[#E8F6FC]" />
                    <p className="px-1 text-sm text-slate-600">Loading inbox…</p>
                  </div>
                ) : messages.length === 0 ? (
                  <div className="flex min-h-[360px] flex-col items-center justify-center px-6 text-center">
                    <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-[#E8F6FC] text-[#0F172A]">
                      <Icon name="mail" className="h-7 w-7" />
                    </div>
                    <h3 className="text-lg font-semibold">No mail yet</h3>
                    <p className="mt-2 max-w-md text-sm text-slate-600">
                      Send a message to this address from Gmail or any other inbox. New mail appears here automatically.
                    </p>
                  </div>
                ) : visibleMessages.length === 0 ? (
                  <div className="flex min-h-[280px] flex-col items-center justify-center px-6 text-center">
                    <h3 className="text-lg font-semibold">No matching mail</h3>
                    <p className="mt-2 text-sm text-slate-600">Try a different sender or subject.</p>
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {visibleMessages.map((message) => (
                      <li key={message.id}>
                        <button
                          type="button"
                          onClick={() => void openMessage(message.id)}
                          className={`flex w-full min-w-0 items-start gap-3 rounded-2xl border px-4 py-3 text-left transition hover:border-[#D7EEF8] hover:bg-[#F8FCFE] ${
                            message.seen ? "border-transparent" : "border-[#D7EEF8] bg-[#F4FBFE]"
                          }`}
                        >
                          <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#6EC1E4] text-sm font-semibold text-[#0F172A]">
                            {initials(message.from.name, message.from.address)}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <p className={`truncate ${message.seen ? "font-medium" : "font-semibold"}`}>
                                {senderLabel(message.from.name, message.from.address)}
                              </p>
                              {!message.seen ? (
                                <span className="rounded-full bg-[#6EC1E4] px-2 py-0.5 text-xs font-semibold text-[#0F172A]">
                                  Unread
                                </span>
                              ) : null}
                            </div>
                            <p className="truncate text-sm text-slate-700">{message.subject}</p>
                            <p className="truncate text-sm text-slate-500">{message.intro}</p>
                          </div>
                          <time className="shrink-0 text-xs text-slate-500">
                            {formatRelativeTime(message.createdAt)}
                          </time>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <div className="p-5">
                <button
                  type="button"
                  onClick={() => {
                    setView("inbox");
                    setSelected(null);
                  }}
                  className="mb-4 text-sm font-semibold text-[#0F172A] underline-offset-4 hover:underline"
                >
                  Back to inbox
                </button>

                {messageLoading || !selected ? (
                  <div className="space-y-3">
                    <div className="h-8 w-2/3 animate-pulse rounded-xl bg-[#E8F6FC]" />
                    <div className="h-64 animate-pulse rounded-2xl bg-[#E8F6FC]" />
                    <p className="text-sm text-slate-600">Opening message…</p>
                  </div>
                ) : (
                  <article>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <h3 className="text-2xl font-semibold">{selected.subject}</h3>
                        <p className="mt-2 text-sm text-slate-600">
                          From {senderLabel(selected.from.name, selected.from.address)}
                        </p>
                        <p className="text-sm text-slate-500">{formatMessageTime(selected.createdAt)}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void removeMessage(selected.id)}
                        disabled={busy}
                        className="rounded-xl border border-[#F1C9C9] px-4 py-2 text-sm font-semibold text-[#0F172A] hover:bg-[#FFF5F5] disabled:opacity-60"
                      >
                        Delete message
                      </button>
                    </div>

                    {selected.attachments.length > 0 ? (
                      <div className="mt-5 rounded-2xl bg-[#F8FCFE] p-4">
                        <p className="text-sm font-semibold">Attachments</p>
                        <ul className="mt-3 space-y-2">
                          {selected.attachments.map((attachment) => (
                            <li
                              key={attachment.id}
                              className="flex flex-col gap-2 rounded-xl bg-white px-3 py-2 ring-1 ring-[#D7EEF8] sm:flex-row sm:items-center sm:justify-between"
                            >
                              <span className="text-sm">
                                {attachment.filename} · {formatBytes(attachment.size)}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  void downloadAttachment(
                                    attachment.id,
                                    attachment.filename,
                                    attachment.contentType,
                                  )
                                }
                                className="rounded-lg bg-[#6EC1E4] px-3 py-1.5 text-sm font-semibold text-[#0F172A]"
                              >
                                Download
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    <div className="mt-5 overflow-hidden rounded-2xl border border-[#D7EEF8]">
                      {selected.html ? (
                        <iframe
                          title="Email HTML content"
                          sandbox=""
                          srcDoc={wrapEmailHtml(selected.html)}
                          className="h-[420px] w-full bg-white"
                        />
                      ) : (
                        <pre className="whitespace-pre-wrap p-4 font-sans text-sm leading-6">
                          {selected.text || "This message has no readable content."}
                        </pre>
                      )}
                    </div>

                    {selected.html && selected.text ? (
                      <details className="mt-4 rounded-2xl bg-[#F8FCFE] p-4">
                        <summary className="cursor-pointer text-sm font-semibold">Plain text version</summary>
                        <pre className="mt-3 whitespace-pre-wrap font-sans text-sm leading-6">
                          {selected.text}
                        </pre>
                      </details>
                    ) : null}
                  </article>
                )}
              </div>
            )}
          </section>
        </div>
      </section>

      <section id="how" className="scroll-mt-24 bg-[#F8FCFE]">
        <div className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-6">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">How it works</p>
          <h2 className="mt-2 text-3xl font-semibold tracking-tight">Three steps, then you are done.</h2>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {STEPS.map((step) => (
              <article key={step.number} className="rounded-[28px] border border-[#D7EEF8] bg-white p-6 shadow-[0_10px_30px_rgba(15,23,42,0.04)]">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#6EC1E4] text-sm font-semibold">
                  {step.number}
                </div>
                <h3 className="mt-4 text-xl font-semibold">{step.title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{step.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="features" className="mx-auto w-full max-w-6xl scroll-mt-24 px-4 py-14 sm:px-6">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">Features</p>
        <h2 className="mt-2 text-3xl font-semibold tracking-tight">Everything needed for a live demo.</h2>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <article key={feature.title} className="rounded-[28px] border border-[#D7EEF8] bg-white p-5 shadow-[0_10px_30px_rgba(15,23,42,0.04)]">
              <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#E8F6FC] text-[#0F172A]">
                <Icon name={feature.icon} />
              </div>
              <h3 className="text-lg font-semibold">{feature.title}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">{feature.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="faq" className="scroll-mt-24 bg-[#F8FCFE]">
        <div className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-6">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">FAQ</p>
          <h2 className="mt-2 text-3xl font-semibold tracking-tight">Questions people ask first.</h2>
          <div className="mt-8 space-y-3">
            {FAQS.map((item) => (
              <details key={item.q} className="group rounded-2xl border border-[#D7EEF8] bg-white px-5 py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-base font-semibold">
                  {item.q}
                  <span className="text-slate-400 transition group-open:rotate-45">+</span>
                </summary>
                <p className="mt-2 text-sm leading-6 text-slate-600">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <footer className="border-t border-[#D7EEF8] bg-white">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <p className="font-semibold text-[#0F172A]">Lazath Temp Email</p>
            <p className="mt-1">Temporary addresses are deleted when you reload the page.</p>
          </div>
          <div className="flex flex-wrap gap-4">
            {NAV.map((item) => (
              <a key={item.href} href={item.href} className="hover:text-[#0F172A]">
                {item.label}
              </a>
            ))}
            <a
              href="https://www.guerrillamail.com"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#0F172A] underline-offset-4 hover:underline"
            >
              Powered by Guerrilla Mail
            </a>
          </div>
        </div>
      </footer>

      {changeOpen ? (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-[#0F172A]/40 p-4 sm:items-center">
          <div className="w-full max-w-md rounded-3xl bg-white p-5 shadow-xl">
            <h2 className="text-lg font-semibold">Choose a custom address</h2>
            <p className="mt-1 text-sm text-slate-600">
              Enter the name before the @ sign. The current mailbox will be replaced.
            </p>
            <label className="mt-4 block text-sm font-medium" htmlFor="custom-name">
              Address name
            </label>
            <input
              id="custom-name"
              value={customName}
              onChange={(event) => setCustomName(event.target.value)}
              placeholder="yourname"
              className="mt-2 w-full rounded-xl border border-[#B9E0F1] px-3 py-2 outline-none focus:border-[#6EC1E4]"
            />
            {domain ? (
              <p className="mt-2 text-sm text-slate-500">
                Preview: {(customName.trim() || "yourname").toLowerCase()}@{domain}
              </p>
            ) : null}
            {customError ? <p className="mt-2 text-sm text-red-700">{customError}</p> : null}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setChangeOpen(false)}
                className="rounded-xl border border-[#D7EEF8] px-4 py-2 text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void changeAddress()}
                disabled={busy}
                className="rounded-xl bg-[#6EC1E4] px-4 py-2 text-sm font-semibold text-[#0F172A] disabled:opacity-60"
              >
                Save address
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {confirmDelete ? (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-[#0F172A]/40 p-4 sm:items-center">
          <div className="w-full max-w-md rounded-3xl bg-white p-5 shadow-xl">
            <h2 className="text-lg font-semibold">Delete this address?</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              The current inbox will be removed and Lazath will create a new temporary address.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rounded-xl border border-[#D7EEF8] px-4 py-2 text-sm font-semibold"
              >
                Keep address
              </button>
              <button
                type="button"
                onClick={() => void deleteMailbox()}
                disabled={busy}
                className="rounded-xl bg-[#6EC1E4] px-4 py-2 text-sm font-semibold text-[#0F172A] disabled:opacity-60"
              >
                Delete and create new
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
