// The @ list above the composer: an ARIA combobox on the message input. Focus stays in the input; the active row is
// announced through aria-activedescendant. Pure UI, no model call, so it works offline.

import { filterMentions, insertMention, mentionAt, menuKey, type MentionOption, type MentionQuery } from "../mentions.ts";

export interface MentionMenu {
  list: HTMLElement; // put inside the composer, which is the positioning box
  status: HTMLElement; // a polite live region for the match count
  close(): void;
}

export function mentionMenu(input: HTMLInputElement, face: (o: MentionOption) => Node, roleLine: (o: MentionOption) => string = (o) => o.role): MentionMenu {
  const list = document.createElement("ul");
  list.id = "mention-list";
  list.className = "mention-list";
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", "Who to tag");
  list.hidden = true;
  const status = document.createElement("p");
  status.className = "sr-only";
  status.setAttribute("role", "status");

  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", list.id);
  input.setAttribute("aria-expanded", "false");

  let shown: MentionOption[] = [];
  let at: MentionQuery | undefined;
  let active = 0;
  let dismissed: string | undefined; // Esc keeps it shut until the text changes

  function close() {
    list.hidden = true;
    shown = [];
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }

  function setActive(k: number) {
    active = k;
    list.querySelectorAll<HTMLElement>("[role=option]").forEach((el, i) => el.setAttribute("aria-selected", String(i === k)));
    const el = list.children[k] as HTMLElement | undefined;
    if (el) {
      input.setAttribute("aria-activedescendant", el.id);
      el.scrollIntoView({ block: "nearest" });
    }
  }

  // Open upward from the composer, and as tall as the room above it allows (the phone keyboard included). If there is
  // more room below, open downward instead.
  function place() {
    const box = (list.offsetParent ?? input).getBoundingClientRect();
    const vv = window.visualViewport;
    const top = vv?.offsetTop ?? 0;
    const bottom = top + (vv?.height ?? window.innerHeight);
    const above = box.top - top - 12;
    const below = bottom - box.bottom - 12;
    const down = above < 180 && below > above;
    list.classList.toggle("below", down);
    list.style.maxHeight = `${Math.max(96, Math.min(420, down ? below : above))}px`;
  }

  function choose(k: number) {
    const o = shown[k];
    if (!o || !at) return;
    const next = insertMention(input.value, at, o);
    input.value = next.value;
    input.setSelectionRange(next.caret, next.caret);
    close();
    status.textContent = `Tagged ${o.name}`;
  }

  function update() {
    const caret = input.selectionStart ?? input.value.length;
    at = input.selectionStart === input.selectionEnd ? mentionAt(input.value, caret) : undefined;
    if (dismissed !== undefined && dismissed !== input.value) dismissed = undefined;
    const next = at && dismissed === undefined ? filterMentions(at.query) : [];
    if (!next.length) {
      if (!list.hidden && at) status.textContent = "No one by that name";
      close();
      return;
    }
    const keep = shown[active] && next.includes(shown[active]) ? next.indexOf(shown[active]) : 0;
    const changed = next.length !== shown.length || next.some((o, i) => o !== shown[i]);
    shown = next;
    if (changed || list.hidden) {
      list.replaceChildren(
        ...shown.map((o, i) => {
          const li = document.createElement("li");
          li.id = `mention-${o.tag}`;
          li.className = "mention-option";
          li.setAttribute("role", "option");
          li.setAttribute("aria-selected", "false");
          li.dataset.target = o.target;
          const name = document.createElement("span");
          name.className = "mention-name";
          name.textContent = o.name;
          const role = document.createElement("span");
          role.className = "mention-role";
          role.textContent = roleLine(o);
          const text = document.createElement("span");
          text.className = "mention-text";
          // The comma is for screen readers: "Wren, Melody".
          const comma = document.createElement("span");
          comma.className = "sr-only";
          comma.textContent = ", ";
          text.append(name, comma, role);
          const tag = document.createElement("span");
          tag.className = "mention-tag";
          tag.setAttribute("aria-hidden", "true");
          tag.textContent = `@${o.tag}`;
          const pic = document.createElement("span");
          pic.className = "mention-face";
          pic.setAttribute("aria-hidden", "true");
          pic.append(face(o));
          li.append(pic, text, tag);
          li.addEventListener("pointermove", () => active !== i && setActive(i));
          li.addEventListener("click", () => choose(i));
          return li;
        }),
      );
      status.textContent = `${shown.length} ${shown.length === 1 ? "match" : "matches"}. Up and down to choose, Enter to tag.`;
    }
    const wasHidden = list.hidden;
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
    if (wasHidden) place();
    setActive(keep);
  }

  // A press on the list must not take focus from the input (that would close it and drop the phone keyboard).
  for (const type of ["pointerdown", "mousedown"]) list.addEventListener(type, (e) => e.preventDefault());

  input.addEventListener("input", update);
  input.addEventListener("click", update);
  input.addEventListener("blur", close);
  input.addEventListener("keydown", (e) => {
    if (e.isComposing || list.hidden) return;
    const action = menuKey(e.key, active, shown.length);
    if (!action) return;
    e.preventDefault();
    e.stopPropagation();
    if (action.kind === "move") setActive(action.active);
    else if (action.kind === "choose") choose(action.index);
    else {
      dismissed = input.value;
      close();
    }
  });
  // The caret moved without typing (arrows, Home, End): the tag under it may have changed.
  input.addEventListener("keyup", (e) => {
    if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) update();
  });
  window.visualViewport?.addEventListener("resize", () => !list.hidden && place());

  return { list, status, close };
}
