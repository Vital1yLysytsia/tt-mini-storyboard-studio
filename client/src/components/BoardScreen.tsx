import { useEffect, useState } from "react";
import type { Board, PictureMode } from "../../../shared/types.ts";
import { approveTake, approveTakes, choosePictures, downloadPhotos, generateAll, generateTake, newScene, unapproveTake } from "../api.ts";
import {
  activeTake,
  lengthLabel,
  queueOrder,
  shownTake,
  stateOf,
  summarize,
  toApprove,
  withApprovals,
  type Approving,
} from "../logic/board.ts";
import { shotsCount } from "../logic/words.ts";
import { useActions } from "../useActions.ts";
import type { Send } from "../useBoard.ts";
import { useDrafts } from "../useDrafts.ts";
import { Icon } from "./Icon.tsx";
import { NewSceneDialog } from "./NewSceneDialog.tsx";
import { PictureSwitch } from "./PictureSwitch.tsx";
import { ShotCard } from "./ShotCard.tsx";
import { ShotDialog } from "./ShotDialog.tsx";
import { Timeline } from "./Timeline.tsx";

type Props = { board: Board; title: string; live: boolean; send: Send };

export function BoardScreen({ board, title, live, send }: Props) {
  const { characters } = board;
  const nameOf = (id: string) => characters.find((c) => c.id === id)?.name ?? id;

  const [approving, setApproving] = useState<Approving>({});
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const { errors, run, clearErrors } = useActions();
  const drafts = useDrafts({ shots: board.shots, live, send, nameOf });

  const shots = withApprovals(board.shots, approving);
  const queue = queueOrder(shots);
  const generating = shots.some((s) => s.takes.some((t) => t.status === "generating"));
  const now = useNow(generating);
  const inWork = generating || queue.length > 0;
  const summary = summarize(shots);
  const approvedCount = shots.filter((s) => s.approvedTakeId).length;
  const approvable = toApprove(shots, chosen);
  const open = shots.find((s) => s.id === openId);

  useEffect(() => {
    if (live) clearErrors();
  }, [live, clearErrors]);

  const choose = (shotId: string, takeId: string) => setChosen((all) => ({ ...all, [shotId]: takeId }));

  const approve = (shotId: string, takeId: string) =>
    run(shotId, `approve ${takeId}`, async () => {
      choose(shotId, takeId);
      setApproving((all) => ({ ...all, [shotId]: takeId }));
      try {
        await send(() => approveTake(shotId, takeId));
      } catch (error) {
        setApproving(({ [shotId]: _, ...rest }) => rest);
        throw error;
      }
    });

  const unapprove = (shotId: string, takeId: string) =>
    run(shotId, "unapprove", async () => {
      choose(shotId, takeId);
      setApproving((all) => ({ ...all, [shotId]: null }));
      try {
        await send(() => unapproveTake(shotId));
      } catch (error) {
        setApproving(({ [shotId]: _, ...rest }) => rest);
        throw error;
      }
    });

  const approveAll = () =>
    run("all", "approve", async () => {
      const takes = Object.fromEntries(approvable.map(({ shotId, takeId }) => [shotId, takeId]));
      setChosen((all) => ({ ...all, ...takes }));
      setApproving((all) => ({ ...all, ...takes }));
      try {
        await send(() => approveTakes(approvable));
      } catch (error) {
        setApproving((all) => Object.fromEntries(Object.entries(all).filter(([id]) => !(id in takes))));
        throw error;
      }
    });

  // Тримаємо затвердження, доки його не покаже сама дошка: якщо прибрати раніше, позначка на мить зникла б.
  useEffect(() => {
    setApproving((all) => {
      const left = Object.entries(all).filter(([id, takeId]) =>
        board.shots.some((s) => s.id === id && s.approvedTakeId !== takeId),
      );
      return left.length === Object.keys(all).length ? all : Object.fromEntries(left);
    });
  }, [board.shots]);

  const generate = (shotId: string) =>
    run(shotId, "generate", async () => {
      if (!(await drafts.flush(shotId))) return setOpenId(shotId);
      const reply = await send(() => generateTake(shotId));
      const shot = reply.shots.find((s) => s.id === shotId);
      const started = shot && activeTake(shot);
      if (started) choose(shotId, started.id);
    });

  const generateRest = () =>
    run("all", "generate", async () => {
      for (const shot of shots.filter((s) => stateOf(s) === "new")) {
        if (!(await drafts.flush(shot.id))) return setOpenId(shot.id);
      }
      await send(generateAll);
    });

  const switchPictures = (mode: PictureMode) => run("pictures", mode, () => send(() => choosePictures(mode)));

  const download = () =>
    run("all", "download", async () => {
      setDownloading(true);
      try {
        await downloadPhotos(title);
      } finally {
        setDownloading(false);
      }
    });

  const startOver = () =>
    run("new", "scene", async () => {
      await send(newScene);
      drafts.clear();
    });

  const neighbour = (step: number) => shots[shots.findIndex((s) => s.id === openId) + step]?.id;

  return (
    <main className="page">
      <header className="board-head">
        <p>
          <b>{title}</b>
          <br />
          {lengthLabel(shots)}
        </p>
        <button
          className="b b2 download"
          onClick={download}
          hidden={approvedCount === 0}
          disabled={downloading}
          title="Завантажити затверджені фото"
          aria-label={`Завантажити затверджені фото: ${approvedCount}`}
        >
          <Icon name="download" size={18} width={1.6} />
          <span>Завантажити фото: {approvedCount}</span>
        </button>
        <button className="b b3" onClick={() => setAsking(true)}>
          Нова сцена
        </button>
      </header>
      <div className="board-title">
        <h1>{summary.headline}</h1>
        <PictureSwitch pictures={board.pictures} error={errors.pictures} onChoose={switchPictures} />
      </div>
      <Timeline shots={shots} now={now} onOpen={setOpenId} />
      <div className="summary">
        <p className="wide-only" aria-live="polite">
          <b>{summary.todo}</b>
          <br />
          {errors.all ? <span className="error-text">{errors.all}</span> : summary.rest}
        </p>
        <p className="narrow-only" aria-live="polite">
          <b>{summary.short}</b>
          {errors.all ? <span className="error-text">{errors.all}</span> : summary.shortRest && <span>{summary.shortRest}</span>}
        </p>
        {(approvable.length > 1 || summary.runAll) && (
          <div className="summary-actions">
            {approvable.length > 1 && (
              <button className="b b2" onClick={approveAll}>
                {approvable.length === shots.length
                  ? `Затвердити всі ${shotsCount(shots.length)}`
                  : `Затвердити готові: ${approvable.length}`}
              </button>
            )}
            {summary.runAll && (
              <button className="b b1" onClick={generateRest}>
                {summary.runAll}
              </button>
            )}
          </div>
        )}
      </div>

      <div className="grid">
        {shots.map((shot) => (
          <ShotCard
            key={shot.id}
            shot={shot}
            shown={shownTake(shot, chosen[shot.id])}
            queue={queue}
            now={now}
            inWork={inWork}
            speaker={shot.line && nameOf(shot.line.speaker)}
            error={errors[shot.id]}
            unsaved={drafts.isStuck(shot)}
            onOpen={() => setOpenId(shot.id)}
            onChoose={(takeId) => choose(shot.id, takeId)}
            onApprove={(takeId) => approve(shot.id, takeId)}
            onUnapprove={(takeId) => unapprove(shot.id, takeId)}
            onGenerate={() => generate(shot.id)}
          />
        ))}
      </div>

      {open && (
        <ShotDialog
          shot={open}
          characters={characters}
          queue={queue}
          now={now}
          inWork={inWork}
          live={live}
          drafts={drafts}
          error={errors[open.id]}
          prev={neighbour(-1)}
          next={neighbour(1)}
          onGo={setOpenId}
          onApprove={(takeId) => approve(open.id, takeId)}
          onUnapprove={(takeId) => unapprove(open.id, takeId)}
          onGenerate={() => generate(open.id)}
          onClose={() => setOpenId(null)}
        />
      )}
      {asking && (
        <NewSceneDialog shots={shots} error={errors.new} onConfirm={startOver} onClose={() => setAsking(false)} />
      )}
    </main>
  );
}

function useNow(active: boolean): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  return now;
}
