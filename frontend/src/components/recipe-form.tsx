"use client";

// 登録(S-03)と編集(S-04)で共通の入力フォーム(docs/requirements/screens.md の5章)。
// 保存の通信と、保存後の移動は、呼び出し側が受け持つ(onSubmit)。

import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useApp } from "@/components/app-provider";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiError } from "@/lib/api";
import { withIcon } from "@/lib/category";
import { useLeaveGuard } from "@/lib/use-leave-guard";
import {
  applyApiErrors,
  MAX_ROWS,
  newIngredientRow,
  newStepRow,
  UNITS,
  UNITS_WITHOUT_QUANTITY,
  snapshot,
  validateForm,
  type FormState,
  type IngredientField,
  type IngredientRow,
  type TopField,
} from "@/lib/recipe-form";
import { canAnimate, CLEAR, fadeIn, gsap, useGSAP } from "@/lib/motion";
import type { Category, RecipeInput } from "@/lib/types";

type Props = {
  heading: string;
  /** 見出しの下に出す小さな説明(複製のとき用) */
  note?: string;
  initial: FormState;
  categories: Category[];
  cancelHref: string;
  /** 保存の通信。成功したら、移る先とお知らせの文言を返す。失敗したときは ApiError を投げる */
  onSubmit: (input: RecipeInput) => Promise<{ href: string; notice: string }>;
};

const NO_UNIT = "none";
const NOT_CHOSEN = "none";

// 一覧に出す値(docs/requirements/functional.md の1.2)
const COOK_MINUTES = Array.from({ length: 36 }, (_, i) => (i + 1) * 5); // 5〜180分
const SERVINGS = Array.from({ length: 10 }, (_, i) => i + 1); // 1〜10人分

// ---------- 行の並べ替え(材料と手順で共通) ----------

function insertAfter<T>(rows: T[], index: number, row: T): T[] {
  return [...rows.slice(0, index + 1), row, ...rows.slice(index + 1)];
}
function swap<T>(rows: T[], a: number, b: number): T[] {
  const next = [...rows];
  [next[a], next[b]] = [next[b], next[a]];
  return next;
}

export function RecipeForm({ heading, note, initial, categories, cancelHref, onSubmit }: Props) {
  const { showAlert, notify } = useApp();
  const formRef = useRef<HTMLFormElement>(null);
  const [form, setForm] = useState<FormState>(initial);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  // 開いた直後の内容と比べて、変わっていれば「離れるときに確認する」対象にする
  const [initialSnapshot] = useState(() => snapshot(initial));
  const dirty = !saved && snapshot(form) !== initialSnapshot;
  const guard = useLeaveGuard(dirty);
  // 行を動かしたあとに、フォーカスを置く場所(描画のあとで、探して合わせる)
  const pendingFocus = useRef<{ selector: string; fallback?: string } | null>(null);
  // 行の動き。add は、足した行が開く。flash は、入れ替えた行を、薄い色で一瞬光らせる
  const pendingMotion = useRef<{ selector: string; kind: "add" | "flash" } | null>(null);

  useEffect(() => {
    const motion = pendingMotion.current;
    pendingMotion.current = null;
    const moved = motion && canAnimate() ? formRef.current?.querySelector<HTMLElement>(motion.selector) : null;
    if (moved && motion?.kind === "add") {
      gsap.from(moved, { height: 0, opacity: 0, overflow: "hidden", duration: 0.25, ease: "power2.out", clearProps: `height,${CLEAR},overflow` });
    } else if (moved) {
      gsap.fromTo(moved, { backgroundColor: "#f7e9e1" }, { backgroundColor: "rgba(247, 233, 225, 0)", duration: 0.6, ease: "power1.out", clearProps: "backgroundColor" });
    }

    const pending = pendingFocus.current;
    if (!pending) return;
    pendingFocus.current = null;
    const root = formRef.current;
    let target = root?.querySelector<HTMLElement>(pending.selector) ?? null;
    if (target instanceof HTMLButtonElement && target.disabled && pending.fallback) {
      target = root?.querySelector<HTMLElement>(pending.fallback) ?? target;
    }
    target?.focus();
  });

  /** 行を消す。動かせるときは、縮んで消えてから、内容を更新する(消えている途中は、もう一度押せない) */
  function removeRow(prefix: "i" | "s", key: number | string, apply: () => void) {
    const row = canAnimate() ? formRef.current?.querySelector<HTMLElement>(`[data-row-key="${prefix}${key}"]`) : null;
    if (!row) return apply();
    if (row.dataset.removing) return;
    row.dataset.removing = "true";
    gsap.to(row, { height: 0, opacity: 0, overflow: "hidden", duration: 0.2, ease: "power1.in", onComplete: apply });
  }

  const set = <K extends "name" | "description" | "cookMinutes" | "servings">(key: K, value: string) =>
    setForm((f) => ({ ...f, [key]: value, errors: { ...f.errors, [key]: undefined } }));

  const setIngredient = (key: number, patch: Partial<IngredientRow>, cleared: IngredientField[]) =>
    setForm((f) => ({
      ...f,
      ingredients: f.ingredients.map((row) =>
        row.key === key
          ? { ...row, ...patch, errors: { ...row.errors, ...Object.fromEntries(cleared.map((c) => [c, undefined])) } }
          : row,
      ),
    }));

  const setStep = (key: number, body: string) =>
    setForm((f) => ({
      ...f,
      steps: f.steps.map((row) => (row.key === key ? { ...row, body, error: undefined } : row)),
    }));

  /** 文字の入力欄の Enter は保存せず、次の入力欄へ移る(複数行の欄は改行) */
  function onKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    const target = event.target as HTMLElement;
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    if (!(target instanceof HTMLInputElement)) return;
    event.preventDefault();
    const fields = Array.from(
      formRef.current?.querySelectorAll<HTMLElement>("input:not([disabled]), textarea:not([disabled]), button[role=combobox]:not([disabled])") ?? [],
    );
    fields[fields.indexOf(target) + 1]?.focus();
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    showAlert("");
    const { form: checked, input } = validateForm(form);
    setForm(checked);
    if (!input) {
      // 最初のエラーの欄へ移る
      requestAnimationFrame(() =>
        formRef.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus(),
      );
      return;
    }
    setSaving(true);
    try {
      const done = await onSubmit(input);
      setSaved(true); // 保存できたので、離れるときの確認は、もう出さない
      notify(done.notice);
      guard.go(done.href);
    } catch (error) {
      setSaving(false);
      if (error instanceof ApiError && error.kind === "invalid") {
        const applied = applyApiErrors(checked, error.fieldErrors);
        setForm(applied.form);
        if (!applied.allShown) showAlert("保存できませんでした");
      } else if (error instanceof ApiError && error.kind === "network") {
        // 応答がないときは、サーバー側では登録できている可能性がある
        showAlert("保存できませんでした。一覧を確認してから、もう一度保存してください");
      } else {
        showAlert("保存できませんでした");
      }
    }
  }

  const categoryItems = categories.map((c) => ({ value: String(c.id), label: withIcon(c.name) }));
  const unitItems = [{ value: NO_UNIT, label: "単位" }, ...UNITS.map((u) => ({ value: u, label: u }))];
  const canAdd = (rows: unknown[]) => rows.length < MAX_ROWS;

  return (
    <form ref={formRef} onSubmit={submit} onKeyDown={onKeyDown} noValidate>
      <h1 className="text-2xl font-bold">{heading}</h1>
      {note && <p className="mt-1 text-sm text-muted-foreground">{note}</p>}

      <div className="mt-6 space-y-4">
        <Field label="レシピ名(必須)" error={form.errors.name} id="name">
          <Input
            id="name"
            value={form.name}
            aria-invalid={!!form.errors.name}
            onChange={(e) => set("name", e.target.value)}
          />
        </Field>

        <Field label="カテゴリ(必須)" error={form.errors.category} id="category">
          <Select
            items={categoryItems}
            value={form.categoryId === "" ? null : form.categoryId}
            onValueChange={(value) =>
              setForm((f) => ({ ...f, categoryId: value ?? "", errors: { ...f.errors, category: undefined } }))
            }
          >
            <SelectTrigger id="category" className="w-48" aria-invalid={!!form.errors.category}>
              <SelectValue placeholder="選んでください" />
            </SelectTrigger>
            <SelectContent>
              {categoryItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field label="説明" error={form.errors.description} id="description">
          <textarea
            id="description"
            rows={3}
            value={form.description}
            aria-invalid={!!form.errors.description}
            onChange={(e) => set("description", e.target.value)}
            className="w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
          />
        </Field>

        <div className="flex gap-6">
          <Field label="調理時間" error={form.errors.cookMinutes} id="cookMinutes">
            <NumberSelect
              id="cookMinutes"
              options={COOK_MINUTES}
              suffix="分"
              saved={initial.cookMinutes}
              value={form.cookMinutes}
              invalid={!!form.errors.cookMinutes}
              onChange={(value) => set("cookMinutes", value)}
            />
          </Field>
          <Field label="人数" error={form.errors.servings} id="servings">
            <NumberSelect
              id="servings"
              options={SERVINGS}
              suffix="人分"
              saved={initial.servings}
              value={form.servings}
              invalid={!!form.errors.servings}
              onChange={(value) => set("servings", value)}
            />
          </Field>
        </div>
      </div>

      <section className="mt-8">
        <h2 className="mb-2 text-lg font-bold">材料(必須)</h2>
        <div className="space-y-2">
          {form.ingredients.map((row, index) => {
            const hasNoQuantityUnit = UNITS_WITHOUT_QUANTITY.includes(row.unit);
            return (
              <div key={row.key} data-row-key={`i${row.key}`}>
                <div className="flex items-start gap-2">
                  <div className="flex-1">
                    <Input
                      aria-label={`材料${index + 1}の名前`}
                      placeholder="材料名"
                      value={row.name}
                      aria-invalid={!!row.errors.name}
                      onChange={(e) => setIngredient(row.key, { name: e.target.value }, ["name"])}
                    />
                  </div>
                  <Input
                    aria-label={`材料${index + 1}の数量`}
                    placeholder="数量"
                    className="w-24"
                    value={row.quantity}
                    disabled={hasNoQuantityUnit}
                    aria-invalid={!!row.errors.quantity}
                    onChange={(e) =>
                      setIngredient(row.key, { quantity: e.target.value }, ["quantity", "unit"])
                    }
                  />
                  <Select
                    items={unitItems}
                    value={row.unit === "" ? NO_UNIT : row.unit}
                    onValueChange={(value) => {
                      const unit = !value || value === NO_UNIT ? "" : value;
                      // 「少々」「適量」を選んだら、数量を消す
                      setIngredient(
                        row.key,
                        UNITS_WITHOUT_QUANTITY.includes(unit) ? { unit, quantity: "" } : { unit },
                        ["unit", "quantity"],
                      );
                    }}
                  >
                    <SelectTrigger
                      aria-label={`材料${index + 1}の単位`}
                      className="w-28"
                      aria-invalid={!!row.errors.unit}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {unitItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    aria-label={`材料${index + 1}の目安(g)`}
                    placeholder="目安(g)"
                    className="w-24"
                    value={row.grams}
                    aria-invalid={!!row.errors.grams}
                    onChange={(e) => setIngredient(row.key, { grams: e.target.value }, ["grams"])}
                  />
                  <RowButtons
                    label={`材料${index + 1}`}
                    canUp={index > 0}
                    canDown={index < form.ingredients.length - 1}
                    canInsert={canAdd(form.ingredients)}
                    canRemove={form.ingredients.length > 1}
                    onUp={() => {
                      pendingFocus.current = { selector: `[data-row-key="i${row.key}"] [data-action=up]`, fallback: `[data-row-key="i${row.key}"] [data-action=down]` };
                      pendingMotion.current = { selector: `[data-row-key="i${row.key}"]`, kind: "flash" };
                      setForm((f) => ({ ...f, ingredients: swap(f.ingredients, index, index - 1) }));
                    }}
                    onDown={() => {
                      pendingFocus.current = { selector: `[data-row-key="i${row.key}"] [data-action=down]`, fallback: `[data-row-key="i${row.key}"] [data-action=up]` };
                      pendingMotion.current = { selector: `[data-row-key="i${row.key}"]`, kind: "flash" };
                      setForm((f) => ({ ...f, ingredients: swap(f.ingredients, index, index + 1) }));
                    }}
                    onInsert={() => {
                      const added = newIngredientRow();
                      pendingFocus.current = { selector: `[data-row-key="i${added.key}"] input` };
                      pendingMotion.current = { selector: `[data-row-key="i${added.key}"]`, kind: "add" };
                      setForm((f) => ({ ...f, ingredients: insertAfter(f.ingredients, index, added) }));
                    }}
                    onRemove={() =>
                      removeRow("i", row.key, () =>
                        setForm((f) => ({ ...f, ingredients: f.ingredients.filter((r) => r.key !== row.key) })),
                      )
                    }
                  />
                </div>
                <RowErrors messages={[row.errors.name, row.errors.quantity, row.errors.unit, row.errors.grams]} />
              </div>
            );
          })}
        </div>
        <Button
          type="button"
          variant="outline"
          className="mt-2"
          disabled={!canAdd(form.ingredients)}
          onClick={() => {
            const added = newIngredientRow();
            pendingFocus.current = { selector: `[data-row-key="i${added.key}"] input` };
            pendingMotion.current = { selector: `[data-row-key="i${added.key}"]`, kind: "add" };
            setForm((f) => ({ ...f, ingredients: [...f.ingredients, added] }));
          }}
        >
          + 材料を追加
        </Button>
      </section>

      <section className="mt-8">
        <h2 className="mb-2 text-lg font-bold">手順(必須)</h2>
        <div className="space-y-2">
          {form.steps.map((row, index) => (
            <div key={row.key} data-row-key={`s${row.key}`}>
              <div className="flex items-start gap-2">
                <span className="w-8 pt-2 text-right text-sm text-muted-foreground">{index + 1}.</span>
                <textarea
                  aria-label={`手順${index + 1}`}
                  rows={2}
                  value={row.body}
                  aria-invalid={!!row.error}
                  onChange={(e) => setStep(row.key, e.target.value)}
                  className="flex-1 rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
                />
                <RowButtons
                  label={`手順${index + 1}`}
                  canUp={index > 0}
                  canDown={index < form.steps.length - 1}
                  canInsert={canAdd(form.steps)}
                  canRemove={form.steps.length > 1}
                  onUp={() => {
                    pendingFocus.current = { selector: `[data-row-key="s${row.key}"] [data-action=up]`, fallback: `[data-row-key="s${row.key}"] [data-action=down]` };
                    pendingMotion.current = { selector: `[data-row-key="s${row.key}"]`, kind: "flash" };
                    setForm((f) => ({ ...f, steps: swap(f.steps, index, index - 1) }));
                  }}
                  onDown={() => {
                    pendingFocus.current = { selector: `[data-row-key="s${row.key}"] [data-action=down]`, fallback: `[data-row-key="s${row.key}"] [data-action=up]` };
                    pendingMotion.current = { selector: `[data-row-key="s${row.key}"]`, kind: "flash" };
                    setForm((f) => ({ ...f, steps: swap(f.steps, index, index + 1) }));
                  }}
                  onInsert={() => {
                    const added = newStepRow();
                    pendingFocus.current = { selector: `[data-row-key="s${added.key}"] textarea` };
                    pendingMotion.current = { selector: `[data-row-key="s${added.key}"]`, kind: "add" };
                    setForm((f) => ({ ...f, steps: insertAfter(f.steps, index, added) }));
                  }}
                  onRemove={() =>
                    removeRow("s", row.key, () =>
                      setForm((f) => ({ ...f, steps: f.steps.filter((r) => r.key !== row.key) })),
                    )
                  }
                />
              </div>
              <div className="pl-10">
                <RowErrors messages={[row.error]} />
              </div>
            </div>
          ))}
        </div>
        <Button
          type="button"
          variant="outline"
          className="mt-2"
          disabled={!canAdd(form.steps)}
          onClick={() => {
            const added = newStepRow();
            pendingFocus.current = { selector: `[data-row-key="s${added.key}"] textarea` };
            pendingMotion.current = { selector: `[data-row-key="s${added.key}"]`, kind: "add" };
            setForm((f) => ({ ...f, steps: [...f.steps, added] }));
          }}
        >
          + 手順を追加
        </Button>
      </section>

      <div className="mt-8 flex justify-end gap-2">
        <Link
          href={cancelHref}
          className={buttonVariants({ variant: "outline" })}
          onClick={(event) => {
            // [キャンセル] は、確認なしで入力内容を破棄する(Ctrl などを押しているときは、ブラウザに任せる)
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            guard.go(cancelHref);
          }}
        >
          キャンセル
        </Link>
        <Button type="submit" disabled={saving}>
          {saving ? "保存中…" : "保存"}
        </Button>
      </div>

      <ConfirmDialog
        open={guard.confirming}
        message="入力した内容は保存されていません。このまま移動しますか?"
        yesLabel="移動する"
        noLabel="とどまる"
        onYes={guard.leave}
        onNo={guard.stay}
      />
    </form>
  );
}

/** 現れるときに、ふわっと出る文字(入力の誤りの表示用) */
function FadeIn({ as: Tag, className, children }: { as: "p" | "li"; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLParagraphElement & HTMLLIElement>(null);
  useGSAP(() => fadeIn(ref.current), { scope: ref });
  return (
    <Tag ref={ref} className={className}>
      {children}
    </Tag>
  );
}

function Field({ label, error, id, children }: { label: string; error?: string; id: TopField | string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">
        {label}
      </label>
      {children}
      {error && <FadeIn as="p" className="mt-1 text-sm text-destructive">{error}</FadeIn>}
    </div>
  );
}

type NumberSelectProps = {
  id: string;
  options: number[];
  suffix: string;
  /** 開いたときの値。一覧になければ、一覧に加える(登録済みの値を、消したり変えたりしないため) */
  saved: string;
  value: string;
  invalid: boolean;
  onChange: (value: string) => void;
};

/** 数を一覧から選ぶ欄(任意の項目)。選んでいないときは、空欄で表示する */
function NumberSelect({ id, options, suffix, saved, value, invalid, onChange }: NumberSelectProps) {
  const numbers = saved === "" ? options : [...new Set([...options, Number(saved)])].sort((a, b) => a - b);
  const items = numbers.map((n) => ({ value: String(n), label: `${n}${suffix}` }));
  return (
    <Select
      items={items}
      value={value === "" ? null : value}
      onValueChange={(next) => onChange(!next || next === NOT_CHOSEN ? "" : next)}
    >
      <SelectTrigger id={id} className="w-32" aria-invalid={invalid}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} className="max-h-72">
        <SelectItem value={NOT_CHOSEN} className="text-muted-foreground">
          選ばない
        </SelectItem>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function RowErrors({ messages }: { messages: (string | undefined)[] }) {
  const shown = messages.filter(Boolean);
  if (shown.length === 0) return null;
  return (
    <ul className="mt-1 space-y-0.5 text-sm text-destructive">
      {shown.map((message) => (
        <FadeIn as="li" key={message}>{message}</FadeIn>
      ))}
    </ul>
  );
}

type RowButtonsProps = {
  label: string;
  canUp: boolean;
  canDown: boolean;
  canInsert: boolean;
  canRemove: boolean;
  onUp: () => void;
  onDown: () => void;
  onInsert: () => void;
  onRemove: () => void;
};

/** 各行の右の、↑ ↓ ＋ × の4つのボタン */
function RowButtons(p: RowButtonsProps) {
  const base = "size-8 px-0 hover:brightness-95";
  // 役割ごとの色(docs/requirements/screens.md の5章)
  const move = `${base} border-row-move-line bg-row-move-soft text-row-move hover:bg-row-move-soft hover:text-row-move`;
  const add = `${base} border-row-add-line bg-row-add-soft text-row-add hover:bg-row-add-soft hover:text-row-add`;
  const remove = `${base} border-row-remove-line bg-row-remove-soft text-row-remove hover:bg-row-remove-soft hover:text-row-remove`;
  // 細い文字だと見づらいので、線の太いアイコンにする(名前は aria-label が受け持つ)
  const icon = { size: 18, strokeWidth: 2.75, "aria-hidden": true } as const;
  return (
    <div className="flex gap-1">
      <Button type="button" variant="outline" className={move} data-action="up" aria-label={`${p.label}を1つ上へ`} title="1つ上へ" disabled={!p.canUp} onClick={p.onUp}>
        <ArrowUp {...icon} />
      </Button>
      <Button type="button" variant="outline" className={move} data-action="down" aria-label={`${p.label}を1つ下へ`} title="1つ下へ" disabled={!p.canDown} onClick={p.onDown}>
        <ArrowDown {...icon} />
      </Button>
      <Button type="button" variant="outline" className={add} data-action="insert" aria-label={`${p.label}の下に行を追加`} title="下に行を追加" disabled={!p.canInsert} onClick={p.onInsert}>
        <Plus {...icon} />
      </Button>
      <Button type="button" variant="outline" className={remove} data-action="remove" aria-label={`${p.label}を削除`} title="この行を削除" disabled={!p.canRemove} onClick={p.onRemove}>
        <X {...icon} />
      </Button>
    </div>
  );
}
