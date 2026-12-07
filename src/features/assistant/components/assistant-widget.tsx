"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";

import { cn } from "cn";
import { SendHorizontal, X } from "lucide-react";

import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Message, MessageContent } from "@/components/ui/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller";

import { askAssistant, type ChangeCard, getAssistantExamples } from "../actions";
import { buildExampleGroups, type ExampleGroup } from "../examples";
import { BotAvatar, TypingDots } from "./bot-avatar";
import styles from "./bot-avatar.module.css";
import { ConfirmCard } from "./confirm-card";

interface ChatMessage {
  id: number;
  from: "bot" | "user";
  text: string;
  suggestions?: string[];
  showExamples?: boolean;
  source?: "ilmu" | "rules";
  card?: ChangeCard;
}

const WELCOME: ChatMessage = {
  id: 0,
  from: "bot",
  text: "Hi! I'm your inventory assistant. I can tell you the status of tools, dispatches and sites, and supervisors can change tools. Tap an example or type your own question.",
  showExamples: true,
};

function Chip({ question, disabled, onAsk }: { question: string; disabled: boolean; onAsk: (q: string) => void }) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="h-auto rounded-full py-1 text-left text-xs font-normal whitespace-normal"
      disabled={disabled}
      onClick={() => onAsk(question)}
    >
      {question}
    </Button>
  );
}

export function AssistantWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME]);
  const [examples, setExamples] = useState<ExampleGroup[]>(() => buildExampleGroups());
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const nextId = useRef(1);
  const loaded = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    if (loaded.current) return;
    loaded.current = true;
    getAssistantExamples()
      .then(setExamples)
      .catch(() => {
        loaded.current = false;
      });
  }, [open]);

  function close() {
    setOpen(false);
    launcherRef.current?.focus();
  }

  function add(message: Omit<ChatMessage, "id">) {
    const id = nextId.current++;
    setMessages((current) => [...current, { ...message, id }]);
  }

  async function ask(question: string) {
    const text = question.trim();
    if (!text || pending) return;
    add({ from: "user", text });
    setDraft("");
    setPending(true);
    try {
      const answer = await askAssistant(text);
      add({ from: "bot", ...answer });
    } catch {
      add({ from: "bot", text: "Something went wrong. Check your connection and try again." });
    } finally {
      setPending(false);
    }
  }

  function fill(question: string) {
    setDraft(question);
    inputRef.current?.focus();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void ask(draft);
  }

  return (
    <>
      {open ? (
        <div
          role="dialog"
          aria-label="Inventory assistant"
          className="bg-background animate-in fade-in slide-in-from-bottom-4 fixed right-4 bottom-24 z-50 flex h-[min(36rem,calc(100dvh-7.5rem))] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border shadow-2xl motion-reduce:animate-none"
          onKeyDown={(event) => {
            if (event.key === "Escape") close();
          }}
        >
          <header className="bg-primary text-primary-foreground flex items-center gap-3 px-4 py-3">
            <BotAvatar className="size-9 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">Inventory Assistant</p>
              <p className="text-xs opacity-80">Live status and confirmed changes</p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => add({ from: "bot", text: "Here is what you can ask me:", showExamples: true })}
            >
              Examples
            </Button>
            <Button type="button" variant="secondary" size="icon-sm" onClick={close} aria-label="Close assistant">
              <X />
            </Button>
          </header>

          <MessageScrollerProvider autoScroll>
            <MessageScroller className="flex-1">
              <MessageScrollerViewport>
                <MessageScrollerContent className="gap-4 p-4" aria-live="polite">
                  {messages.map((message) => (
                    <MessageScrollerItem key={message.id} messageId={String(message.id)}>
                      <Message align={message.from === "user" ? "end" : "start"}>
                        <MessageContent>
                          <Bubble
                            variant={message.from === "user" ? "default" : "muted"}
                            align={message.from === "user" ? "end" : "start"}
                            className="max-w-[90%]"
                          >
                            <BubbleContent className="whitespace-pre-wrap">{message.text}</BubbleContent>
                          </Bubble>
                          {message.source ? (
                            <p className="text-muted-foreground -mt-1.5 px-1 text-[0.7rem]">
                              {message.source === "ilmu" ? "Answered with ILMU" : "Basic mode"}
                            </p>
                          ) : null}
                          {message.card ? (
                            <ConfirmCard card={message.card} onResult={(text) => add({ from: "bot", text })} />
                          ) : null}
                          {message.showExamples
                            ? examples.map((group) => (
                                <div key={group.label} className="space-y-1.5">
                                  <p className="text-muted-foreground text-xs font-medium">{group.label}</p>
                                  <div className="flex flex-wrap gap-1.5">
                                    {group.questions.map((q) => (
                                      <Chip
                                        key={q}
                                        question={q}
                                        disabled={pending}
                                        onAsk={group.fillOnly ? fill : ask}
                                      />
                                    ))}
                                  </div>
                                </div>
                              ))
                            : null}
                          {message.suggestions?.length ? (
                            <div className="flex flex-wrap gap-1.5">
                              {message.suggestions.map((q) => (
                                <Chip key={q} question={q} disabled={pending} onAsk={ask} />
                              ))}
                            </div>
                          ) : null}
                        </MessageContent>
                      </Message>
                    </MessageScrollerItem>
                  ))}
                  {pending ? (
                    <MessageScrollerItem messageId="typing">
                      <Bubble variant="muted">
                        <BubbleContent>
                          <TypingDots />
                        </BubbleContent>
                      </Bubble>
                    </MessageScrollerItem>
                  ) : null}
                </MessageScrollerContent>
              </MessageScrollerViewport>
              <MessageScrollerButton />
            </MessageScroller>
          </MessageScrollerProvider>

          <form onSubmit={submit} className="flex gap-2 border-t p-3">
            <Input
              ref={inputRef}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="e.g. Where is TL-001?"
              aria-label="Your question"
              maxLength={200}
              autoComplete="off"
            />
            <Button type="submit" size="icon" disabled={pending || !draft.trim()} aria-label="Send">
              <SendHorizontal />
            </Button>
          </form>
        </div>
      ) : null}

      <button
        ref={launcherRef}
        type="button"
        className="group/bot bg-primary text-primary-foreground focus-visible:ring-ring/50 fixed right-5 bottom-5 z-50 flex size-15 items-center justify-center rounded-full shadow-lg transition-transform outline-none hover:scale-105 focus-visible:ring-4"
        aria-label={open ? "Close assistant" : "Open inventory assistant"}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? null : (
          <span aria-hidden="true" className={cn("border-primary absolute inset-0 rounded-full border-2", styles.ring)} />
        )}
        <BotAvatar className="size-10" />
      </button>
    </>
  );
}
