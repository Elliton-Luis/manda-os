"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  RotateCcw,
  Send,
  X,
} from "lucide-react";
import {
  ASSISTANT_NODES,
  AssistantActionLink,
  AssistantNode,
  AssistantOption,
  findBestNodeForQuery,
} from "@/lib/assistant-kb";

interface ChatMessage {
  id: string;
  sender: "bot" | "user";
  text: string;
  options?: AssistantOption[];
  actionLink?: AssistantActionLink;
}

function renderFormattedText(text: string) {
  // Suporta **negrito** e *itálico* de forma segura (sem dangerouslySetInnerHTML)
  return text.split("\n").map((line, lineIdx) => {
    const parts = line.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
    return (
      <p key={lineIdx} className={lineIdx > 0 ? "mt-1.5" : ""}>
        {parts.map((part, idx) => {
          if (part.startsWith("**") && part.endsWith("**")) {
            return (
              <strong key={idx} className="font-semibold text-[#1b191a]">
                {part.slice(2, -2)}
              </strong>
            );
          }
          if (part.startsWith("*") && part.endsWith("*")) {
            return (
              <em key={idx} className="italic">
                {part.slice(1, -1)}
              </em>
            );
          }
          return <span key={idx}>{part}</span>;
        })}
      </p>
    );
  });
}

function MiniBotIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* Antena */}
      <path
        d="M16 5.5V9"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="16" cy="4.5" r="1.6" fill="currentColor" />
      {/* Cabeça arredondada */}
      <rect
        x="6"
        y="9.5"
        width="20"
        height="16"
        rx="5"
        stroke="currentColor"
        strokeWidth="2"
      />
      {/* Orelhinhas laterais */}
      <path
        d="M4 15.5V19.5M28 15.5V19.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {/* Olhos com piscadinha suave */}
      <g className="bot-eyes">
        <circle cx="12.5" cy="16.5" r="1.6" fill="currentColor" />
        <circle cx="19.5" cy="16.5" r="1.6" fill="currentColor" />
      </g>
      {/* Sorriso mínimo */}
      <path
        d="M13 21C14 22 18 22 19 21"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

function createInitialMessage(): ChatMessage {
  const root = ASSISTANT_NODES.root;
  return {
    id: "welcome",
    sender: "bot",
    text: root.answer,
    options: root.options,
  };
}

export function HelpAssistant() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    createInitialMessage(),
  ]);
  const [typing, setTyping] = useState(false);
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, typing, open]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  function enqueueBotReply(userLabel: string, targetNode: AssistantNode) {
    if (typing) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: "user",
      text: userLabel,
    };

    setMessages((prev) => [...prev, userMsg]);
    setTyping(true);

    // Emula "Digitando..." de ~850ms a 1100ms
    const delay = 850 + Math.floor(Math.random() * 250);
    timerRef.current = window.setTimeout(() => {
      const botMsg: ChatMessage = {
        id: `b-${Date.now()}`,
        sender: "bot",
        text: targetNode.answer,
        options: targetNode.options,
        actionLink: targetNode.actionLink,
      };
      setMessages((prev) => [...prev, botMsg]);
      setTyping(false);
    }, delay);
  }

  function handleSelectOption(opt: AssistantOption) {
    const node = ASSISTANT_NODES[opt.id] || ASSISTANT_NODES.root;
    enqueueBotReply(opt.label.replace(/^←\s*/, ""), node);
  }

  function handleSendInput(e: React.FormEvent) {
    e.preventDefault();
    const query = input.trim();
    if (!query || typing) return;
    setInput("");
    const matched = findBestNodeForQuery(query);
    enqueueBotReply(query, matched);
  }

  function handleReset() {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    setTyping(false);
    setMessages([createInitialMessage()]);
  }

  return (
    <div className="no-print fixed bottom-5 right-5 z-40">
      {open ? (
        <div className="animate-assistant-enter glass-card flex h-[470px] w-[calc(100vw-2.5rem)] max-w-[360px] flex-col overflow-hidden rounded-xl shadow-2xl">
          {/* Cabeçalho do assistente */}
          <div className="flex items-center justify-between gap-2 bg-[#b83b45] px-4 py-3 text-[#f4f7fc]">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#f4f7fc]/12 text-[#f4f7fc]">
                <MiniBotIcon className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-semibold leading-none">
                  Assistente mandaOS
                </p>
                <p className="mt-0.5 text-[10px] text-[#f4f7fc]/65">
                  {typing ? "Digitando..." : "Online · Tire qualquer dúvida"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleReset}
                title="Reiniciar conversa"
                aria-label="Reiniciar conversa"
                className="rounded-md p-1.5 text-[#f4f7fc]/70 transition hover:bg-[#f4f7fc]/10 hover:text-[#f4f7fc]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                title="Fechar assistente"
                aria-label="Fechar assistente"
                className="rounded-md p-1.5 text-[#f4f7fc]/70 transition hover:bg-[#f4f7fc]/10 hover:text-[#f4f7fc]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Área de mensagens */}
          <div
            ref={scrollRef}
            className="flex-1 space-y-3 overflow-y-auto px-3.5 py-3.5"
          >
            {messages.map((msg, idx) => {
              const isLast = idx === messages.length - 1;
              if (msg.sender === "user") {
                return (
                  <div
                    key={msg.id}
                    className="animate-msg-enter flex justify-end"
                  >
                    <div className="max-w-[82%] rounded-xl rounded-br-sm bg-[#b83b45] px-3 py-2 text-xs text-[#f4f7fc]">
                      {msg.text}
                    </div>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="animate-msg-enter space-y-2">
                  <div className="max-w-[92%] rounded-xl rounded-bl-sm border border-[#1b191a]/[0.07] bg-[#f8fbff]/90 px-3.5 py-2.5 text-xs leading-relaxed text-[#282526]">
                    {renderFormattedText(msg.text)}

                    {msg.actionLink && (
                      <Link
                        href={msg.actionLink.href}
                        onClick={() => setOpen(false)}
                        className="mt-2.5 inline-flex items-center gap-1 rounded-md bg-[#b83b45] px-2.5 py-1 text-[11px] font-medium text-[#f4f7fc] transition duration-400 hover:bg-[#a1313a]"
                      >
                        <span>{msg.actionLink.label}</span>
                        <ArrowUpRight className="h-3 w-3" />
                      </Link>
                    )}
                  </div>

                  {isLast && !typing && msg.options && msg.options.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {msg.options.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleSelectOption(opt)}
                          className="btn-glass rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium text-[#1b191a]"
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {typing && (
              <div className="animate-msg-enter flex items-center gap-2">
                <div className="inline-flex items-center gap-1.5 rounded-xl rounded-bl-sm border border-[#1b191a]/[0.07] bg-[#f8fbff]/90 px-3.5 py-2 text-xs text-[#5c5758]">
                  <span>Digitando</span>
                  <span className="inline-flex gap-0.5">
                    <span className="h-1 w-1 animate-bounce rounded-full bg-[#5c5758] [animation-delay:-0.2s]" />
                    <span className="h-1 w-1 animate-bounce rounded-full bg-[#5c5758] [animation-delay:-0.1s]" />
                    <span className="h-1 w-1 animate-bounce rounded-full bg-[#5c5758]" />
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Input de pergunta livre */}
          <form
            onSubmit={handleSendInput}
            className="flex items-center gap-2 border-t border-[#1b191a]/[0.07] bg-[#f4f7fc]/80 p-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Escreva sua dúvida aqui..."
              maxLength={120}
              className="glass-input flex-1 rounded-lg px-3 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={!input.trim() || typing}
              aria-label="Enviar pergunta"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#b83b45] text-[#f4f7fc] transition duration-400 hover:bg-[#a1313a] disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      ) : (
        <div className="animate-float-gentle">
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Abrir assistente de ajuda"
            className="group inline-flex items-center gap-2 rounded-xl bg-[#b83b45] px-3.5 py-2.5 text-xs font-semibold text-[#f4f7fc] shadow-[0_10px_24px_-8px_rgba(184,59,69,0.55)] ring-1 ring-white/20 transition-all duration-400 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:scale-[1.03] hover:bg-[#a1313a] hover:shadow-[0_14px_28px_-8px_rgba(184,59,69,0.68)] active:scale-[0.98]"
          >
            <MiniBotIcon className="h-5 w-5 transition-transform duration-400 group-hover:scale-110" />
            <span>Ajuda</span>
          </button>
        </div>
      )}
    </div>
  );
}
