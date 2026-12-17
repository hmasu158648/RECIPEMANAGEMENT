// お気に入りのしおり。登録済みは塗りつぶし、未登録は線だけ(色だけに頼らない)。
// しおりの形は Lucide の「bookmark」(ISC ライセンス。Copyright (c) Lucide Icons and Contributors)。

type Props = {
  recipeName: string;
  isFavorite: boolean;
  onToggle: () => void;
  disabled?: boolean;
};

export function BookmarkButton({ recipeName, isFavorite, onToggle, disabled }: Props) {
  const label = isFavorite ? "お気に入りを解除" : "お気に入りに登録";
  return (
    <button
      type="button"
      title={label}
      aria-label={`${recipeName}: ${label}`}
      aria-pressed={isFavorite}
      disabled={disabled}
      onClick={onToggle}
      className="inline-flex size-9 shrink-0 items-center justify-center rounded-md text-bookmark hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
    >
      <svg
        viewBox="0 0 24 24"
        width="22"
        height="22"
        aria-hidden="true"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        // 塗りの濃さで、登録済み(1)と未登録(0)を表す。濃さなら、0.5秒かけて徐々に変えられる
        className="transition-[fill-opacity] duration-500 motion-reduce:transition-none"
        style={{ fillOpacity: isFavorite ? 1 : 0 }}
      >
        <path d="M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z" />
      </svg>
    </button>
  );
}
