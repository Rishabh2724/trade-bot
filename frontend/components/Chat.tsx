"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  ApiError,
  getConversationHistory,
  sendChatMessage,
  type ChatSource,
  type Role,
} from "@/lib/api";

const STORAGE_KEY = "tradecopilot.conversation_id";

const EXAMPLES = [
  "Analyze BTCUSDT on the 15m timeframe.",
  "What about the FVG?",
  "Where is liquidity?",
  "Explain CHoCH.",
];

interface UiMessage {
  role: Role;
  content: string;
  sources?: ChatSource[];
  error?: boolean;
}

export default function Chat() {
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);

  // The handed-over ?q= must wait for history to load, otherwise it would
  // start a brand-new conversation while the old one is still being restored.
  const [restored, setRestored] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const router = useRouter();
  const handoff = useSearchParams().get("q");

  // Restore the previous conversation on mount.
  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) {
      setRestored(true);
      return;
    }

    setConversationId(stored);

    getConversationHistory(stored)
      .then((history) => {
        setMessages(
          history.messages.map((message) => ({
            role: message.role,
            content: message.content,
          })),
        );
      })
      .catch((error) => {
        // A stale id (e.g. the backend DB was reset) should not block the UI.
        if (error instanceof ApiError && error.status === 404) {
          localStorage.removeItem(STORAGE_KEY);
          setConversationId(null);
        }
      })
      .finally(() => setRestored(true));
  }, []);

  // Keep the newest message in view.
  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, pending]);

  const submit = useCallback(
    async (text: string) => {
      const question = text.trim();
      if (!question || pending) return;

      setInput("");
      setPending(true);
      setMessages((current) => [
        ...current,
        { role: "user", content: question },
      ]);

      try {
        const result = await sendChatMessage(question, conversationId);

        if (result.conversation_id !== conversationId) {
          setConversationId(result.conversation_id);
          localStorage.setItem(STORAGE_KEY, result.conversation_id);
        }

        setMessages((current) => [
          ...current,
          {
            role: "assistant",
            content: result.answer,
            sources: result.sources,
          },
        ]);
      } catch (error) {
        const detail =
          error instanceof ApiError
            ? error.message
            : "Something went wrong. Please try again.";

        setMessages((current) => [
          ...current,
          { role: "assistant", content: detail, error: true },
        ]);
      } finally {
        setPending(false);
        textareaRef.current?.focus();
      }
    },
    [conversationId, pending],
  );

  // Send a question deep-linked from the dashboard, exactly once.
  const sent = useRef(false);

  useEffect(() => {
    if (!restored || !handoff || sent.current) return;

    sent.current = true;
    submit(handoff);

    // Drop ?q= so a reload does not ask the same question again.
    router.replace("/chat", { scroll: false });
  }, [restored, handoff, submit, router]);

  function onKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends, Shift+Enter inserts a newline.
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit(input);
    }
  }

  function newConversation() {
    localStorage.removeItem(STORAGE_KEY);
    setConversationId(null);
    setMessages([]);
    textareaRef.current?.focus();
  }

  return (
    <div className="chat-page">
      <header className="chat-heading">
        <div>
          <p className="eyebrow">Trading research</p>
          <h1 className="page-title">Research assistant</h1>
          <p className="page-description">
            Ask about market structure, price context or trading concepts.
          </p>
        </div>
        {messages.length > 0 ? (
          <button
            type="button"
            onClick={newConversation}
            className="secondary-button"
          >
            <span aria-hidden>+</span>
            New conversation
          </button>
        ) : null}
      </header>

      <div ref={scrollRef} className="chat-stream">
        {!restored ? (
          <p className="m-auto text-xs text-muted">Restoring conversation…</p>
        ) : messages.length === 0 && !pending ? (
          <div className="chat-welcome">
            <div className="chat-welcome-mark" aria-hidden>
              <svg viewBox="0 0 20 20" width="21" height="21" fill="none">
                <path
                  d="M3 14.5 7.2 10l3 2.5L17 5.5M12.8 5.5H17v4.2"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <h2 className="chat-welcome-title">A clearer view of the market.</h2>
            <p className="chat-welcome-copy">
              Get deterministic market context, then ask follow-up questions.
              Trading concepts are grounded in the reference library and cited
              in the answer.
            </p>

            <div className="prompt-list">
              {EXAMPLES.map((example) => (
                <button
                  key={example}
                  type="button"
                  onClick={() => submit(example)}
                  className="prompt-button"
                >
                  {example}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((message, index) => (
            <div
              key={index}
              className={`message-row ${message.role === "user" ? "user" : ""}`}
            >
              {message.role === "assistant" ? (
                <span className="message-avatar" aria-hidden>
                  TC
                </span>
              ) : null}

              <div className="message-content">
                <span className="message-label">
                  {message.role === "user" ? "You" : "Trade Copilot"}
                </span>
                <div
                  className={`message-bubble ${message.error ? "error" : ""}`}
                >
                  {message.content}
                </div>

                {message.sources && message.sources.length > 0 ? (
                  <details className="source-details">
                    <summary>
                      References · {message.sources.length} source
                      {message.sources.length === 1 ? "" : "s"}
                    </summary>

                    {message.sources.map((source, sourceIndex) => (
                      <div key={sourceIndex} className="source-card">
                        <div className="font-mono text-[10px] text-accent">
                          [{source.source}
                          {source.page != null ? `, p. ${source.page}` : ""}]
                          {source.score != null
                            ? ` · relevance ${source.score.toFixed(3)}`
                            : ""}
                        </div>
                        <div className="mt-1.5 text-muted">{source.text}</div>
                      </div>
                    ))}
                  </details>
                ) : null}
              </div>

              {message.role === "user" ? (
                <span className="message-avatar" aria-hidden>
                  YOU
                </span>
              ) : null}
            </div>
          ))
        )}

        {pending ? (
          <div className="message-row">
            <span className="message-avatar" aria-hidden>
              TC
            </span>
            <div className="message-content">
              <span className="message-label">Trade Copilot</span>
              <div className="message-bubble text-muted">
                Building market context…
              </div>
            </div>
          </div>
        ) : null}
      </div>

      <div className="chat-composer-wrap">
        <div className="chat-composer">
          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            placeholder="Ask about BTCUSDT, market structure, liquidity…"
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={onKeyDown}
            disabled={pending}
            className="chat-input"
            aria-label="Your question"
          />
          <button
            type="button"
            onClick={() => submit(input)}
            disabled={pending || !input.trim()}
            className="send-button"
          >
            Send
            <svg aria-hidden viewBox="0 0 16 16" width="14" height="14" fill="none">
              <path
                d="M3 8h9m-4-4 4 4-4 4"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
        <div className="composer-hint">
          <span>Enter to send · Shift+Enter for a new line</span>
          <span>Research context is not financial advice</span>
        </div>
      </div>
    </div>
  );
}
