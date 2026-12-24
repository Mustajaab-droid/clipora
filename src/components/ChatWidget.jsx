import { useEffect, useRef } from "react";

// Chatwoot live chat. The website token is public by design; set VITE_CHATWOOT_TOKEN to an
// empty value to turn the widget off.
const TOKEN = (import.meta.env.VITE_CHATWOOT_TOKEN ?? "eaYm9B8WAs3tARmgscUTeLJw").trim();
const BASE_URL = (import.meta.env.VITE_CHATWOOT_BASE_URL || "https://app.chatwoot.com").trim().replace(/\/+$/, "");

let readyPromise = null;

// Adds the Chatwoot script once and resolves with window.$chatwoot when the widget is ready.
function loadChatwoot() {
  if (!readyPromise) {
    readyPromise = new Promise(resolve => {
      window.addEventListener("chatwoot:ready", () => resolve(window.$chatwoot), { once: true });
      // Chatwoot's own bubble is hidden: the Clipora Assistant bubble opens it with "Talk to a human".
      // Its unread-message preview popup is off too; the red count on our bubble shows new replies.
      window.chatwootSettings = { position: "right", type: "standard", hideMessageBubble: true, showUnreadMessagesDialog: false };
      const script = document.createElement("script");
      script.src = `${BASE_URL}/packs/js/sdk.js`;
      script.async = true;
      script.onload = () => window.chatwootSDK?.run({ websiteToken: TOKEN, baseUrl: BASE_URL });
      // Added a few seconds after the page has loaded, so the chat never slows down the first view.
      const add = () => setTimeout(() => document.body.appendChild(script), 3000);
      if (document.readyState === "complete") add();
      else window.addEventListener("load", add, { once: true });
    });
  }
  return readyPromise;
}

// Resolves with window.$chatwoot once the widget is ready; never resolves when it is off or blocked.
export function whenChatReady() {
  return TOKEN ? loadChatwoot() : new Promise(() => {});
}

export function ChatWidget({ hidden, user }) {
  const identified = useRef(false);

  useEffect(() => {
    if (TOKEN) loadChatwoot();
  }, []);

  // Hidden in the editor and on the auth pages (CSS in app.css); an open chat is closed there.
  useEffect(() => {
    document.documentElement.classList.toggle("chat-hidden", hidden);
    if (hidden && TOKEN) loadChatwoot().then(chat => chat?.toggle("close"));
  }, [hidden]);

  // A click or tap outside the open Chatwoot window closes it. Clicks inside the window happen in
  // its iframe and never reach this page; the holder check covers its frame and edges.
  useEffect(() => {
    if (!TOKEN) return undefined;
    function handlePointerDown(event) {
      const chat = window.$chatwoot;
      if (!chat?.isOpen) return;
      if (event.target instanceof Element && event.target.closest(".woot-widget-holder, .woot--bubble-holder")) return;
      chat.toggle("close");
    }
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, []);

  // Tell Chatwoot who is chatting; forget them on logout.
  const id = user?.id || "";
  const name = user?.name || "";
  const email = user?.email || "";
  useEffect(() => {
    if (!TOKEN) return;
    loadChatwoot().then(chat => {
      if (!chat) return;
      if (id) {
        chat.setUser(id, { name, email });
        identified.current = true;
      } else if (identified.current) {
        chat.reset();
        identified.current = false;
      }
    });
  }, [id, name, email]);

  return null;
}
