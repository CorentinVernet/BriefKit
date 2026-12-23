/**
 * Field rendering and validation.
 *
 * Each field is described by JSON and rendered with createElement + textContent:
 * no user data ever goes through innerHTML, so the strict CSP holds and XSS is
 * not possible.
 *
 * An answer is `{ value?, unknown? }`. "I don't know" is a first-class answer:
 * the control is disabled, the field counts as answered, and the document lists
 * it under "points to define with the provider".
 *
 * Accessibility rules kept here:
 *  - a required single control carries `required` and `aria-required`; a radio
 *    group puts `required` on each radio; a required checkbox group announces
 *    "Required" in its legend, next to an asterisk hidden from assistive
 *    technologies;
 *  - the error node exists in the DOM from the start (`role="alert"`) and is only
 *    emptied or filled: removing it with `hidden` would take it out of the
 *    accessibility tree exactly when it must announce something;
 *  - the budget slider is decorative: the number input is the keyboard path and
 *    the only control with an accessible name.
 *
 * The option lists are resolved from the active namespace bundle by the caller
 * and attached as `field.__options`: the field renderer never fetches anything.
 */

import { t, tRaw, formatCurrency } from "./i18n.js";
import { createMockupEditor } from "./mockup.js";

/** Tiny DOM helper. */
export function createElement(tag, props = {}, children = []) {
  const node = document.createElement(tag);

  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) {
      continue;
    }
    if (key === "class") {
      node.className = String(value);
    } else if (key === "text") {
      node.textContent = String(value);
    } else if (key === "dataset") {
      Object.assign(node.dataset, value);
    } else if (key.startsWith("on") && typeof value === "function") {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === "value") {
      node.value = String(value);
    } else {
      node.setAttribute(key, value === true ? "" : String(value));
    }
  }

  for (const child of children) {
    if (child !== null && child !== undefined) {
      node.append(child);
    }
  }

  return node;
}

/** Stable DOM id from an answer path. */
export function idFromPath(path) {
  return `f-${String(path).replace(/[^A-Za-z0-9_-]/g, "-")}`;
}

/** Option list of a field, as [{ value, label }]. */
function optionEntries(field) {
  const raw = field.__options ?? tRaw(field.optionsKey);
  return raw && typeof raw === "object" ? Object.entries(raw) : [];
}

/**
 * True when the field's own option list already offers a "don't know" answer.
 * check-schema refuses that combination; the renderer also refuses to add the
 * generic checkbox, so a bad dataset can never produce two identical choices.
 */
function hasOwnUnknownOption(field) {
  return optionEntries(field).some(([value]) => value === "unknown" || value === "advice");
}

function hasValue(answer) {
  if (!answer || answer.unknown) {
    return false;
  }
  const { value } = answer;
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  return value !== undefined && value !== null && String(value).trim() !== "";
}

/** Deliberately permissive: the browser validates too, and the PDF must accept real addresses. */
export function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(value).trim());
}

/** Allows spaces, dots, dashes, parentheses and a leading +. */
export function isValidPhone(value) {
  const cleaned = String(value).trim();
  if (!/^[+()\d\s.-]+$/.test(cleaned)) {
    return false;
  }
  const digits = cleaned.replace(/\D/g, "");
  return digits.length >= 6 && digits.length <= 15;
}

/**
 * A link must be a real URL with a host, and must use https.
 * `new URL()` rejects "https://" on its own, so that case is covered here.
 */
export function isValidUrl(value) {
  const raw = String(value).trim();
  if (!raw) {
    return false;
  }
  let url;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") {
    return false;
  }
  return url.hostname.length > 0 && url.hostname.includes(".");
}

/**
 * Validates one field.
 * @returns {string | null} an i18n key describing the problem, or null
 */
export function validateField(field, answer) {
  if (field.type === "mockup") {
    return null;
  }
  if (field.type === "repeat") {
    const items = Array.isArray(answer?.value) ? answer.value : [];
    if (items.length < (field.min ?? 0)) {
      return "validation.required";
    }
    for (const item of items) {
      for (const subField of field.fields ?? []) {
        const error = validateField(subField, item?.[subField.id] ?? {});
        if (error) {
          return error;
        }
      }
    }
    return null;
  }

  // A stored answer may still carry "unknown" from a version of the form that
  // offered it on this field. When the field no longer offers it, the stale flag
  // is ignored and the field counts as empty.
  const effective =
    field.unknownAllowed === false && answer?.unknown
      ? { ...answer, unknown: false, value: "" }
      : answer;

  if (effective?.unknown) {
    return null;
  }
  if (field.type === "slider" && effective?.noMaximum) {
    return null;
  }
  if (!hasValue(effective)) {
    return field.required ? "validation.required" : null;
  }

  if (field.type === "email" && !isValidEmail(effective.value)) {
    return "validation.email";
  }
  if (field.type === "tel" && !isValidPhone(effective.value)) {
    return "validation.phone";
  }
  if (field.type === "url" && !isValidUrl(effective.value)) {
    return "validation.url";
  }

  if (field.type === "number" || field.type === "slider") {
    const numeric = Number(effective.value);
    if (Number.isNaN(numeric)) {
      return "validation.range";
    }
    if (field.min !== undefined && numeric < field.min) {
      return "validation.range";
    }
    if (field.max !== undefined && numeric > field.max) {
      return "validation.range";
    }
  }

  if (field.maxLength && String(effective.value).length > field.maxLength) {
    return "validation.tooLong";
  }

  return null;
}

/* ---------- Controls ---------- */

/** Attributes shared by every single control. */
function requiredAttributes(field) {
  return field.required ? { required: true, "aria-required": "true" } : {};
}

function textControl(field, path, api, describedBy) {
  const type = field.type === "email" ? "email" : field.type === "tel" ? "tel" : field.type === "url" ? "url" : "text";
  return createElement("input", {
    class: "field__control",
    id: idFromPath(path),
    type,
    maxlength: field.maxLength ?? null,
    autocomplete: field.autocomplete ?? "off",
    spellcheck: field.spellcheck === false ? "false" : null,
    "aria-describedby": describedBy || null,
    ...requiredAttributes(field),
    value: api.get().value ?? "",
    onInput: (event) => api.set({ value: event.target.value })
  });
}

function numberControl(field, path, api, describedBy) {
  return createElement("input", {
    class: "field__control",
    id: idFromPath(path),
    type: "number",
    min: field.min ?? null,
    max: field.max ?? null,
    step: field.step ?? 1,
    inputmode: "numeric",
    "aria-describedby": describedBy || null,
    ...requiredAttributes(field),
    value: api.get().value ?? "",
    onInput: (event) => api.set({ value: event.target.value === "" ? "" : Number(event.target.value) })
  });
}

function textareaControl(field, path, api, describedBy) {
  const node = createElement("textarea", {
    class: "field__control",
    id: idFromPath(path),
    rows: field.rows ?? 4,
    maxlength: field.maxLength ?? null,
    "aria-describedby": describedBy || null,
    ...requiredAttributes(field),
    onInput: (event) => api.set({ value: event.target.value })
  });
  node.value = api.get().value ?? "";
  return node;
}

function optionRow(inputId, inputProps, label) {
  return createElement("label", { class: "option", for: inputId }, [
    createElement("input", { class: "option__control", id: inputId, ...inputProps }),
    createElement("span", { class: "option__text", text: label })
  ]);
}

function radioControl(field, path, api, describedBy) {
  const answer = api.get();
  const group = createElement("div", { class: "field__options" });

  for (const [value, label] of optionEntries(field)) {
    group.append(
      optionRow(
        `${idFromPath(path)}-${value}`,
        {
          type: "radio",
          name: path,
          value,
          checked: answer.value === value,
          required: field.required ? true : null,
          "aria-describedby": describedBy || null,
          onChange: () => api.set({ value, unknown: false })
        },
        label
      )
    );
  }

  return group;
}

function checkboxGroupControl(field, path, api, describedBy) {
  const selected = new Set(Array.isArray(api.get().value) ? api.get().value : []);
  const group = createElement("div", { class: "field__options" });

  for (const [value, label] of optionEntries(field)) {
    group.append(
      optionRow(
        `${idFromPath(path)}-${value}`,
        {
          type: "checkbox",
          name: path,
          value,
          checked: selected.has(value),
          "aria-describedby": describedBy || null,
          onChange: (event) => {
            if (event.target.checked) {
              selected.add(value);
            } else {
              selected.delete(value);
            }
            api.set({ value: [...selected], unknown: false });
          }
        },
        label
      )
    );
  }

  return group;
}

function selectControl(field, path, api, describedBy) {
  const answer = api.get();
  const select = createElement(
    "select",
    {
      class: "field__control",
      id: idFromPath(path),
      "aria-describedby": describedBy || null,
      ...requiredAttributes(field),
      onChange: (event) => api.set({ value: event.target.value, unknown: false })
    },
    [createElement("option", { value: "", text: t("questionnaire.choose") })]
  );

  for (const [value, label] of optionEntries(field)) {
    select.append(createElement("option", { value, text: label, selected: answer.value === value }));
  }

  return select;
}

/**
 * Budget slider. The visible range input is decorative: it carries
 * `aria-hidden`, is not focusable, and mirrors the number input, which keeps the
 * accessible name and the typed value. A live label shows the formatted amount
 * and is pointed at by `aria-describedby`, so a screen reader announces the
 * amount in the visitor's currency.
 */
function sliderControl(field, path, api, describedBy) {
  const answer = api.get();
  const isNoMaximum = Boolean(answer.noMaximum);
  const numberId = idFromPath(path);
  const rangeId = `${numberId}-range`;
  const noMaxId = `${numberId}-nomax`;
  const valueId = `${numberId}-value`;
  const minimum = field.min ?? 0;
  const maximum = field.max ?? 5000;
  const step = field.step ?? 50;

  const valueLabel = createElement("span", { class: "slider__value", id: valueId, text: "" });

  const number = createElement("input", {
    class: "field__control slider__input--number",
    type: "number",
    id: numberId,
    min: minimum,
    max: maximum,
    step,
    inputmode: "numeric",
    "aria-describedby": [describedBy, valueId].filter(Boolean).join(" "),
    value: answer.value ?? "",
    disabled: isNoMaximum,
    onInput: (event) => {
      if (event.target.value !== "") {
        range.value = event.target.value;
      }
      api.set({ value: event.target.value === "" ? "" : Number(event.target.value), noMaximum: false });
      syncLabel();
    }
  });

  const range = createElement("input", {
    class: "slider__input",
    type: "range",
    id: rangeId,
    min: minimum,
    max: maximum,
    step,
    value: Number(answer.value ?? minimum),
    disabled: isNoMaximum,
    "aria-hidden": "true",
    tabindex: "-1",
    onInput: (event) => {
      number.value = event.target.value;
      api.set({ value: Number(event.target.value), noMaximum: false });
      syncLabel();
    }
  });

  function syncLabel() {
    if (number.disabled) {
      valueLabel.textContent = t("questionnaire.noMaximum");
      return;
    }
    const current = Number(number.value);
    valueLabel.textContent = number.value !== "" && Number.isFinite(current) ? formatCurrency(current) : "";
  }

  const wrapper = createElement("div", { class: "slider" }, [
    createElement("div", { class: "slider__row" }, [range, number, valueLabel])
  ]);

  if (field.allowNoMaximum) {
    wrapper.append(
      createElement("label", { class: "option option--compact", for: noMaxId }, [
        createElement("input", {
          class: "option__control",
          type: "checkbox",
          id: noMaxId,
          checked: isNoMaximum,
          onChange: (event) => {
            const checked = event.target.checked;
            range.disabled = checked;
            number.disabled = checked;
            api.set({ value: checked ? null : Number(range.value), noMaximum: checked, unknown: false });
            syncLabel();
          }
        }),
        createElement("span", { class: "option__text", text: t("questionnaire.noMaximum") })
      ])
    );
  }

  syncLabel();
  return wrapper;
}

function repeatControl(field, path, api) {
  const container = createElement("div", { class: "repeat" });
  const minimum = field.min ?? 1;
  const maximum = field.max ?? 3;
  const initial = Array.isArray(api.get().value) ? api.get().value : [];

  if (initial.length < minimum) {
    while (initial.length < minimum) {
      initial.push({});
    }
    api.set({ value: initial });
  }

  const rerender = () => {
    const items = Array.isArray(api.get().value) ? api.get().value : [];
    container.replaceChildren();

    items.forEach((item, index) => {
      const card = createElement("fieldset", { class: "repeat__item" }, [
        createElement("legend", { class: "repeat__legend", text: t("questionnaire.repeatItem", { number: index + 1 }) })
      ]);

      for (const subField of field.fields ?? []) {
        const subApi = {
          get: () => item[subField.id] ?? {},
          set: (patch) => {
            item[subField.id] = { ...(item[subField.id] ?? {}), ...patch };
            api.set({ value: items });
          }
        };
        card.append(
          renderField(subField, `${path}.${index}.${subField.id}`, subApi, { compact: true, hideUnknown: true })
        );
      }

      if (items.length > minimum) {
        card.append(
          createElement("button", {
            class: "button button--ghost button--small repeat__remove",
            type: "button",
            text: t("questionnaire.removeRepeat"),
            onClick: () => {
              items.splice(index, 1);
              api.set({ value: items });
              rerender();
            }
          })
        );
      }

      container.append(card);
    });

    if (items.length < maximum) {
      container.append(
        createElement("button", {
          class: "button button--ghost button--small",
          type: "button",
          text: t("questionnaire.addRepeat"),
          onClick: () => {
            items.push({});
            api.set({ value: items });
            rerender();
          }
        })
      );
    }
  };

  rerender();
  return container;
}

function presetControl(field, path, api, options) {
  const presets = Array.isArray(options.presets) ? options.presets : [];
  const current = api.get().value;
  const container = createElement("div", { class: "presets" });

  const addCard = (id, title, summary, range) => {
    const inputId = `${idFromPath(path)}-${id}`;
    container.append(
      createElement("label", { class: "preset", for: inputId }, [
        createElement("input", {
          class: "option__control",
          type: "radio",
          id: inputId,
          name: path,
          value: id,
          checked: current === id,
          onChange: () => {
            api.set({ value: id, unknown: false });
            options.onPresetChosen?.(id);
          }
        }),
        createElement("span", { class: "preset__text" }, [
          createElement("span", { class: "preset__title", text: title }),
          createElement("span", { class: "preset__summary", text: summary }),
          range
        ])
      ])
    );
  };

  for (const preset of presets) {
    let range = null;
    if (typeof preset.budgetMin === "number" && typeof preset.budgetMax === "number") {
      range = createElement("span", { class: "preset__range" }, [
        createElement("span", {
          text: t("presets.range", {
            min: formatCurrency(preset.budgetMin),
            max: formatCurrency(preset.budgetMax)
          })
        })
      ]);
    }
    addCard(preset.id, t(preset.nameKey), t(preset.summaryKey), range);
  }

  if (field.allowCustom) {
    addCard("custom", t("questionnaire.customPreset"), t("questionnaire.customPresetSummary"), null);
  }

  if (options.presetsUpdatedAt && !options.presetsProvisional) {
    container.append(
      createElement("p", {
        class: "presets__meta",
        text: t("presets.updatedOn", { date: options.presetsUpdatedAt })
      })
    );
  }
  if (options.presetsWarning) {
    container.append(createElement("p", { class: "presets__warning", text: options.presetsWarning }));
  }

  return container;
}

/**
 * Keeps the last word and the help button on the same line. The button stays a
 * sibling of the label; only the visible text is split into two labels so the
 * browser never leaves the "?" alone on the next line.
 */
function splitLastWord(text) {
  const match = /^(.*\s)(\S+)$/.exec(String(text ?? ""));
  if (!match) {
    return { prefix: "", last: String(text ?? "") };
  }
  return { prefix: match[1], last: match[2] };
}

function booleanControl(field, path, api, describedBy, helpButton) {
  const inputId = idFromPath(path);
  const labelText = t(field.labelKey);
  const split = helpButton ? splitLastWord(labelText) : null;
  const input = createElement("input", {
    class: "option__control",
    type: "checkbox",
    id: inputId,
    checked: api.get().value === true,
    "aria-describedby": describedBy || null,
    onChange: (event) => api.set({ value: event.target.checked, unknown: false })
  });
  if (!split) {
    return createElement("label", { class: "option option--standalone", for: inputId }, [
      input,
      createElement("span", { class: "option__text", text: labelText })
    ]);
  }
  return createElement("div", { class: "field__inline-row" }, [
    input,
    createElement("span", { class: "field__checkbox-text" }, [
      createElement("label", { class: "option option--standalone", for: inputId }, [
        createElement("span", { class: "option__text", text: split.prefix })
      ]),
      createElement("span", { class: "field__tail" }, [
        createElement("label", { class: "option option--standalone", for: inputId }, [
          createElement("span", { class: "option__text", text: split.last })
        ]),
        helpButton
      ])
    ])
  ]);
}

/**
 * Renders one field: label, help panel, control, "I don't know" and the error
 * slot that is always present.
 */
export function renderField(field, path, api, options = {}) {
  if (field.type === "notice") {
    const text = typeof options.resolveText === "function" ? options.resolveText(field.textKey) : t(field.textKey);
    return createElement("p", { class: "notice", text });
  }

  const inputId = idFromPath(path);
  const helpId = `${inputId}-help`;
  const errorId = `${inputId}-error`;
  const describedBy = [field.helpKey ? helpId : null, errorId].filter(Boolean).join(" ");

  const wrapper = createElement("div", {
    class: `field${options.compact ? " field--compact" : ""}${
      field.type === "mockup" ? " field--mockup" : ""
    }`,
    dataset: { path }
  });

  const labelText = t(field.labelKey);
  const isGroup =
    field.type === "radio" || field.type === "checkbox-group" || field.type === "mockup";
  const inlineLabel = field.type === "boolean";
  const marker = field.required
    ? createElement("span", { class: "field__required", "aria-hidden": "true", text: "*" })
    : null;

  let helpButton = null;
  let helpPanel = null;
  let inlineHelp = null;
  if (field.helpKey && field.helpInline) {
    inlineHelp = createElement("p", {
      class: "field__help-inline",
      id: helpId,
      text: t(field.helpKey)
    });
  } else if (field.helpKey) {
    helpPanel = createElement("div", { class: "help-panel", id: helpId, hidden: true }, [
      createElement("p", { class: "help__text", text: t(field.helpKey) }),
      field.helpLink
        ? createElement("p", { class: "help__link" }, [
            createElement("a", {
              href: field.helpLink.href,
              target: "_blank",
              rel: "noopener noreferrer",
              text: t(field.helpLink.labelKey || "questionnaire.learnMore")
            }),
            createElement("span", { class: "help__external", "aria-hidden": "true", text: " \u2197" })
          ])
        : null
    ]);
    helpButton = createElement("button", {
      class: "help-toggle",
      type: "button",
      "aria-expanded": "false",
      "aria-controls": helpId,
      "aria-label": t("questionnaire.helpFor", { question: labelText }),
      text: "?"
    });
    helpButton.addEventListener("click", () => {
      const expanded = helpButton.getAttribute("aria-expanded") === "true";
      helpButton.setAttribute("aria-expanded", expanded ? "false" : "true");
      helpPanel.hidden = expanded;
    });
  }

  const unknownId = `${inputId}-unknown`;
  const canUnknown =
    field.unknownAllowed !== false && !options.hideUnknown && !hasOwnUnknownOption(field);
  const isSingleLineText = ["text", "email", "tel", "url", "number"].includes(field.type);
  let unknownToggle = null;
  let unknownLabel = null;

  function syncUnknown() {
    if (!unknownToggle) {
      return;
    }
    const unknown = Boolean(api.get().unknown);
    wrapper.querySelectorAll("input, select, textarea").forEach((element) => {
      if (element.id !== unknownId) {
        element.disabled = unknown;
      }
    });
    wrapper.classList.toggle("field--unknown", unknown);
  }

  if (canUnknown) {
    unknownToggle = createElement("input", {
      class: "option__control",
      type: "checkbox",
      id: unknownId,
      checked: Boolean(api.get().unknown),
      onChange: (event) => {
        api.set({ unknown: event.target.checked });
        syncUnknown();
      }
    });
    unknownLabel = createElement("label", { class: "option option--compact", for: unknownId }, [
      unknownToggle,
      createElement("span", { class: "option__text", text: t("questionnaire.unknown") })
    ]);
  }

  let group = null;
  let heading = null;

  if (isGroup) {
    const split = helpButton ? splitLastWord(labelText) : null;
    heading = createElement("div", { class: "field__heading" }, [
      createElement("span", { class: "field__label", "aria-hidden": "true" }, [
        createElement("span", { text: split ? split.prefix : labelText }),
        split ? null : marker
      ]),
      split
        ? createElement("span", { class: "field__tail" }, [
            createElement("span", { class: "field__label", "aria-hidden": "true" }, [
              createElement("span", { text: split.last }),
              marker
            ]),
            helpButton
          ])
        : helpButton
    ]);
    wrapper.append(heading);
    if (inlineHelp) {
      wrapper.append(inlineHelp);
    }
    group = createElement(
      "fieldset",
      {
        class: "field__group",
        "aria-describedby": describedBy
      },
      [
        createElement("legend", { class: "visually-hidden" }, [
          createElement("span", { text: labelText }),
          field.required && field.type === "checkbox-group"
            ? createElement("span", {
                class: "visually-hidden",
                text: ` ${t("questionnaire.required")}`
              })
            : null
        ])
      ]
    );
    wrapper.append(group);
    if (helpPanel) {
      group.append(helpPanel);
    }
  } else if (!inlineLabel) {
    const split = helpButton ? splitLastWord(labelText) : null;
    heading = createElement("div", { class: "field__heading" }, [
      createElement("label", { class: "field__label", for: inputId }, [
        createElement("span", { text: split ? split.prefix : labelText }),
        split ? null : marker
      ]),
      split
        ? createElement("span", { class: "field__tail" }, [
            createElement("label", { class: "field__label", for: inputId }, [
              createElement("span", { text: split.last }),
              marker
            ]),
            helpButton
          ])
        : helpButton
    ]);
    wrapper.append(heading);
    if (helpPanel) {
      wrapper.append(helpPanel);
    }
    if (inlineHelp) {
      wrapper.append(inlineHelp);
    }
  }

  let control;
  switch (field.type) {
    case "email":
    case "tel":
    case "url":
    case "text":
      control = textControl(field, path, api, describedBy);
      break;
    case "number":
      control = numberControl(field, path, api, describedBy);
      break;
    case "textarea":
      control = textareaControl(field, path, api, describedBy);
      break;
    case "radio":
      control = radioControl(field, path, api, describedBy);
      break;
    case "checkbox-group":
      control = checkboxGroupControl(field, path, api, describedBy);
      break;
    case "select":
      control = selectControl(field, path, api, describedBy);
      break;
    case "slider":
      control = sliderControl(field, path, api, describedBy);
      break;
    case "repeat":
      control = repeatControl(field, path, api);
      break;
    case "boolean":
      control = booleanControl(field, path, api, describedBy, helpButton);
      break;
    case "preset":
      control = presetControl(field, path, api, options);
      break;
    case "mockup":
      control = createMockupEditor({
        value: api.get().value,
        onChange: (value) => api.set({ value, unknown: false })
      });
      break;
    default:
      control = createElement("p", { class: "field__error", text: `${t("validation.loadError")} (${field.type})` });
  }

  if (unknownLabel) {
    if (group) {
      control.append(unknownLabel);
    } else if (heading && isSingleLineText) {
      control = createElement("div", { class: "field__control-row" }, [control, unknownLabel]);
    } else if (heading) {
      heading.append(unknownLabel);
    }
  }

  const controlSlot = createElement("div", { class: "field__control-slot" }, [control]);
  group ? group.append(controlSlot) : wrapper.append(controlSlot);
  if (inlineLabel && helpPanel) {
    wrapper.append(helpPanel);
  }
  if (inlineLabel && inlineHelp) {
    wrapper.append(inlineHelp);
  }
  if (unknownLabel && !group && !heading) {
    wrapper.append(unknownLabel);
  }
  if (unknownToggle) {
    syncUnknown();
  }

  // Always in the DOM, always role="alert": an empty alert is silent, a hidden
  // one would be invisible to assistive technologies when it fills up.
  wrapper.append(createElement("p", { class: "field__error", id: errorId, role: "alert" }));

  return wrapper;
}

/**
 * Shows or clears the error message of one field.
 * @param {HTMLElement} wrapper
 * @param {string | null} messageKey
 */
export function setFieldError(wrapper, messageKey) {
  const error = wrapper.querySelector(".field__error");
  if (!error) {
    return;
  }

  wrapper.querySelectorAll("input, select, textarea").forEach((control) => {
    if (control.id.endsWith("-unknown")) {
      return;
    }
    if (messageKey) {
      control.setAttribute("aria-invalid", "true");
    } else {
      control.removeAttribute("aria-invalid");
    }
  });

  error.textContent = messageKey ? t(messageKey) : "";
  wrapper.classList.toggle("field--invalid", Boolean(messageKey));
}
