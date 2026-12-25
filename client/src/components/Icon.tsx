import type { ShotState } from "../logic/board.ts";

const paths = {
  approved: "M3 8.5l3.2 3.2L13 5",
  ready: "M8 3a5 5 0 1 0 .01 0",
  generating: "M8 2.5a5.5 5.5 0 1 1-5.5 5.5",
  queued: "M8 2.5a5.5 5.5 0 1 0 .01 0M8 5v3.2l2 1.3",
  failed: "M8 3v5.5M8 12.5v.01",
  new: "M8 3.5v9M3.5 8h9",
  close: "M4 4l8 8M12 4l-8 8",
  back: "M10 3L5 8l5 5",
  forward: "M6 3l5 5-5 5",
  down: "M3 6l5 5 5-5",
  download: "M8 2.5v7.5M4.5 7L8 10.5 11.5 7M3 13.5h10",
  edit: "M2.7 13.3l.6-3 7.5-7.6a1.3 1.3 0 0 1 1.9 0l.6.6a1.3 1.3 0 0 1 0 1.9l-7.6 7.5z",
} satisfies Record<ShotState | "close" | "back" | "forward" | "down" | "download" | "edit", string>;

type Props = { name: keyof typeof paths; size?: number; width?: number };

export const Icon = ({ name, size = 16, width = 2 }: Props) => (
  <svg
    className={name === "generating" ? "spin" : `icon-${name}`}
    width={size}
    height={size}
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth={width}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={paths[name]} pathLength={1} />
  </svg>
);
