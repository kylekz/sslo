import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import {
  COLOURS,
  drawScene,
  findNote,
  laneAt,
  RULER,
  secondsAt,
  tickAt,
  ticksAt,
  type View,
} from "@/lib/beatmap-canvas";
import type { Charts } from "@/lib/song-files";
import { decodeSound, openSong, type SongPlayer } from "@/lib/song-player";
import {
  BOARDS,
  countNotes,
  findFaults,
  lengthOf,
  type Level,
  LEVELS,
  type Note,
  PLACES,
  type Point,
  swingOf,
} from "@sslo/beatmaps/chart";
import {
  addJoint,
  addNote,
  drawNote,
  moveEnd,
  moveNote,
  record,
  redo,
  removeNote,
  replaceNote,
  replacePart,
  snap,
  startHistory,
  ticksTo,
  undo,
} from "@sslo/beatmaps/edit";
import { describeSlots } from "@sslo/beatmaps/features";
import { generateNotes, type Model } from "@sslo/beatmaps/generate";
import modelAddress from "@sslo/beatmaps/model.json?url";
import { type Places, TICKS_PER_BEAT } from "@sslo/beatmaps/seq";
import { useMutation } from "@tanstack/react-query";
import { useBlocker } from "@tanstack/react-router";
import { type KeyboardEvent, type PointerEvent, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";

type AllNotes = Readonly<Record<Level, ReadonlyArray<Note>>>;

const HEIGHT = { easy: 220, normal: 280, hard: 380 } as const satisfies Record<Level, number>;

const GRIDS: ReadonlyArray<{ readonly name: string; readonly places: Places }> = [
  { name: "1 beat", places: [0] },
  { name: "1/2 beat", places: [0, 128] },
  { name: "1/3 beat", places: PLACES.eighths },
  { name: "1/4 beat", places: PLACES.none },
  { name: "1/4 beat, late", places: PLACES.sixteenths },
  { name: "1/8 beat", places: [0, 32, 64, 96, 128, 160, 192, 224] },
];

const ZOOMS = [
  { pixels: 40, name: "Far" },
  { pixels: 80, name: "Normal" },
  { pixels: 160, name: "Close" },
];

const AMOUNTS = [
  { amount: 0.8, name: "fewer notes" },
  { amount: 1, name: "as many notes as in the original game" },
  { amount: 1.2, name: "more notes" },
];

/** What a pointer that is held down does. */
type Drag =
  | { readonly kind: "draw"; readonly from: Point; readonly to: Point }
  | {
      readonly kind: "move" | "end";
      readonly note: Note;
      readonly from: Point;
      readonly to: Point;
    };

/** The note a drag would leave behind if it ended now. */
const resultOf = (drag: Drag, grid: Places, lanes: ReadonlyArray<number>): Note => {
  const { from, to } = drag;
  if (drag.kind === "draw") return drawNote(from, to);
  if (drag.kind === "end") return moveEnd(drag.note, to);
  const steps = lanes.indexOf(to.lane) - lanes.indexOf(from.lane);
  const { tick } = drag.note;
  const moved = snap(tick + to.tick - from.tick, grid) - snap(tick, grid);
  return moveNote(drag.note, moved, steps, lanes);
};

export function BeatmapEditor({
  song,
  charts,
  isSaving,
  onSave,
}: {
  /** The song as the game plays it. */
  song: ArrayBuffer;
  charts: Charts;
  isSaving: boolean;
  onSave: (charts: Charts) => void;
}) {
  const [player, setPlayer] = useState<SongPlayer>();
  useEffect(() => {
    let opened: SongPlayer | undefined;
    let isGone = false;
    openSong(song).then(
      (ready) => {
        opened = ready;
        if (isGone) ready.close();
        else setPlayer(ready);
      },
      (error: Error) => {
        console.error(error);
        toast.error("This browser cannot play the song.");
      },
    );
    return () => {
      isGone = true;
      opened?.close();
    };
  }, [song]);

  if (player === undefined) return <p className="text-muted-foreground">Loading the song</p>;
  return <Editor player={player} song={song} charts={charts} isSaving={isSaving} onSave={onSave} />;
}

function Editor({
  player,
  song,
  charts,
  isSaving,
  onSave,
}: {
  player: SongPlayer;
  song: ArrayBuffer;
  charts: Charts;
  isSaving: boolean;
  onSave: (charts: Charts) => void;
}) {
  const id = useId();
  const scroller = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  const [level, setLevel] = useState<Level>("easy");
  const [history, setHistory] = useState(() =>
    startHistory<AllNotes>({
      easy: charts.easy.notes,
      normal: charts.normal.notes,
      hard: charts.hard.notes,
    }),
  );
  const [selected, setSelected] = useState<Note>();
  const [drag, setDrag] = useState<Drag>();
  const [grid, setGrid] = useState<Places>(() => PLACES[swingOf(charts.hard.notes)]);
  const [zoom, setZoom] = useState(80);
  const [hasClicks, setHasClicks] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [amount, setAmount] = useState(1);

  const chart = charts[level];
  const { tempos } = chart;
  const bpm = tempos[0]?.bpm ?? 120;
  const { lanes } = BOARDS[level];
  const notes = history.present[level];
  const faults = findFaults({ ...chart, notes });
  const isChanged = history.past.length > 0;
  const height = HEIGHT[level];
  const width = (lengthOf(tempos) / TICKS_PER_BEAT) * zoom;

  useBlocker({
    shouldBlockFn: () => isChanged && !window.confirm("Leave without saving the beatmaps?"),
    enableBeforeUnload: isChanged,
  });

  const viewNow = (): View => ({
    lanes,
    bpm,
    pixelsPerBeat: zoom,
    scrolled: scroller.current?.scrollLeft ?? 0,
    width: scroller.current?.clientWidth ?? 0,
    height,
  });

  /** What the canvas shows while a note is dragged. */
  const dragged = drag && resultOf(drag, grid, lanes);
  const shown =
    drag === undefined || dragged === undefined
      ? notes
      : drag.kind === "draw"
        ? addNote(notes, dragged)
        : replaceNote(notes, drag.note, dragged);

  useEffect(() => {
    let frame = 0;
    const isDark = window.matchMedia("(prefers-color-scheme: dark)");
    const draw = () => {
      const box = scroller.current;
      const seconds = player.now();
      if (player.isPlaying() && seconds >= player.duration) {
        player.jump(0);
        setIsPlaying(false);
      }
      if (box !== null && canvas.current !== null) {
        const now = ticksAt(seconds, bpm);
        if (player.isPlaying())
          box.scrollLeft = (now / TICKS_PER_BEAT) * zoom - box.clientWidth / 4;
        drawScene(
          canvas.current,
          {
            notes: shown,
            selected: dragged ?? selected,
            faults,
            peaks: player.peaks,
            grid,
            now,
          },
          viewNow(),
          COLOURS[isDark.matches ? "dark" : "light"],
        );
      }
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  });

  const play = (all: ReadonlyArray<Note> = notes, isLoud = hasClicks) => {
    player.play(isLoud ? all.map(({ tick }) => secondsAt(tick, bpm)) : []);
    setIsPlaying(true);
  };
  const pause = () => {
    player.pause();
    setIsPlaying(false);
  };

  const change = (next: ReadonlyArray<Note>, select?: Note) => {
    setHistory(record(history, { ...history.present, [level]: next }));
    setSelected(select);
    // The clicks were planned when the song started
    if (player.isPlaying()) play(next);
  };
  const goBack = (move: typeof undo<AllNotes>) => {
    setHistory(move(history));
    setSelected(undefined);
  };
  const remove = () => {
    if (selected !== undefined) change(removeNote(notes, selected));
  };
  const nudge = (places: number, steps: number) => {
    if (selected === undefined) return;
    const moved = moveNote(selected, ticksTo(places, selected.tick, grid), steps, lanes);
    change(replaceNote(notes, selected, moved), moved);
  };
  const stretch = (places: number) => {
    if (selected === undefined) return;
    const last = selected.joints.at(-1) ?? selected;
    const tick = last.tick + ticksTo(places, last.tick, grid);
    const longer = moveEnd(selected, { tick, lane: last.lane });
    change(replaceNote(notes, selected, longer), longer);
  };

  const pointAt = (event: PointerEvent, isSnapped: boolean): Point => {
    const box = event.currentTarget.getBoundingClientRect();
    const view = viewNow();
    const tick = tickAt(event.clientX - box.left, view);
    return {
      tick: isSnapped ? snap(tick, grid) : tick,
      lane: laneAt(event.clientY - box.top, view),
    };
  };

  const press = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return;
    const box = event.currentTarget.getBoundingClientRect();
    const [x, y] = [event.clientX - box.left, event.clientY - box.top];
    if (y < RULER) {
      const wasPlaying = player.isPlaying();
      player.jump(secondsAt(tickAt(x, viewNow()), bpm));
      if (wasPlaying) play();
      return;
    }
    if (event.shiftKey && selected !== undefined) {
      const longer = addJoint(selected, pointAt(event, true));
      if (longer !== selected) change(replaceNote(notes, selected, longer), longer);
      return;
    }
    const hit = findNote(notes, x, y, viewNow());
    event.currentTarget.setPointerCapture(event.pointerId);
    if (hit === undefined) {
      const from = pointAt(event, true);
      setSelected(undefined);
      setDrag({ kind: "draw", from, to: from });
    } else {
      const from = pointAt(event, false);
      const { note } = hit;
      setSelected(note);
      setDrag(
        hit.isEnd
          ? { kind: "end", note, from, to: note.joints.at(-1) ?? note }
          : { kind: "move", note, from, to: from },
      );
    }
  };
  const release = () => {
    if (drag === undefined || dragged === undefined) return;
    setDrag(undefined);
    // A click without a move only selects the note
    if (drag.kind === "draw" || JSON.stringify(dragged) !== JSON.stringify(drag.note))
      change(shown, dragged);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const isUndo = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z";
    const keys = new Map([
      [" ", () => (isPlaying ? pause() : play())],
      ["Delete", remove],
      ["Backspace", remove],
      ["ArrowLeft", () => (event.shiftKey ? stretch(-1) : nudge(-1, 0))],
      ["ArrowRight", () => (event.shiftKey ? stretch(1) : nudge(1, 0))],
      ["ArrowUp", () => nudge(0, -1)],
      ["ArrowDown", () => nudge(0, 1)],
    ]);
    const act = isUndo ? () => goBack(event.shiftKey ? redo : undo) : keys.get(event.key);
    if (act === undefined) return;
    event.preventDefault();
    act();
  };

  const generate = useMutation({
    mutationFn: async (isPart: boolean) => {
      const response = await fetch(modelAddress);
      const model: Model = await response.json();
      const beats = Math.floor(lengthOf(tempos) / TICKS_PER_BEAT);
      const slots = describeSlots(await decodeSound(song), {
        bpm,
        offset: 0,
        beats,
        swing: swingOf(notes),
      });
      const seed = Math.floor(Math.random() * 1_000_000);
      const made = generateNotes(model, slots, { amount, seed })[level];
      const view = viewNow();
      return isPart ? replacePart(notes, made, tickAt(0, view), tickAt(view.width, view)) : made;
    },
    onSuccess: (made) => change(made),
    onError: (error) => {
      console.error(error);
      toast.error("That did not work. The notes are still the same.");
    },
  });

  const showFault = () => {
    const [fault] = faults;
    if (fault === undefined || scroller.current === null) return;
    scroller.current.scrollLeft =
      (fault.tick / TICKS_PER_BEAT) * zoom - scroller.current.clientWidth / 2;
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button className="w-16" onClick={() => (isPlaying ? pause() : play())}>
          {isPlaying ? "Pause" : "Play"}
        </Button>
        <div role="group" aria-label="Level" className="flex gap-1">
          {LEVELS.map((name) => (
            <Button
              key={name}
              variant={name === level ? "secondary" : "ghost"}
              aria-pressed={name === level}
              className="capitalize"
              onClick={() => {
                setLevel(name);
                setSelected(undefined);
                if (isPlaying) play(history.present[name]);
              }}
            >
              {name}
            </Button>
          ))}
        </div>
        <span className="text-muted-foreground tabular-nums">{countNotes(notes)} notes</span>
        <Label className="ml-2">
          <Switch
            checked={hasClicks}
            onCheckedChange={(isOn) => {
              setHasClicks(isOn);
              if (isPlaying) play(notes, isOn);
            }}
          />
          Click on every note
        </Label>
        <div className="ml-auto flex gap-2">
          <Button
            variant="outline"
            disabled={history.past.length === 0}
            onClick={() => goBack(undo)}
          >
            Undo
          </Button>
          <Button
            variant="outline"
            disabled={history.future.length === 0}
            onClick={() => goBack(redo)}
          >
            Redo
          </Button>
          <Button
            disabled={
              !isChanged ||
              isSaving ||
              LEVELS.some(
                (name) => findFaults({ ...charts[name], notes: history.present[name] }).length > 0,
              )
            }
            onClick={() => {
              onSave({
                easy: { ...charts.easy, notes: history.present.easy },
                normal: { ...charts.normal, notes: history.present.normal },
                hard: { ...charts.hard, notes: history.present.hard },
              });
            }}
          >
            Save beatmaps
          </Button>
        </div>
      </div>

      <div
        ref={scroller}
        role="application"
        aria-label={`Notes of the ${level} beatmap`}
        aria-describedby={`${id}-help`}
        tabIndex={0}
        className="@container overflow-x-auto rounded-md border bg-card outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
        onKeyDown={onKeyDown}
      >
        <div style={{ width, height }}>
          <canvas
            ref={canvas}
            className="sticky left-0 block touch-pan-x"
            style={{ width: "100cqw", height }}
            onPointerDown={press}
            onPointerMove={(event) => {
              const [exact, snapped] = [pointAt(event, false), pointAt(event, true)];
              // The last movement can arrive after the finger is up, and must not start the drag again
              setDrag((now) => now && { ...now, to: now.kind === "move" ? exact : snapped });
            }}
            onPointerUp={release}
            onPointerCancel={() => setDrag(undefined)}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Label htmlFor={`${id}-grid`}>
          Grid
          <NativeSelect
            id={`${id}-grid`}
            value={GRIDS.find(({ places }) => places === grid)?.name}
            onChange={(event) =>
              setGrid(GRIDS.find(({ name }) => name === event.target.value)?.places ?? grid)
            }
          >
            {GRIDS.map(({ name }) => (
              <NativeSelectOption key={name} value={name}>
                {name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Label>
        <Label htmlFor={`${id}-zoom`}>
          Zoom
          <NativeSelect
            id={`${id}-zoom`}
            value={zoom}
            onChange={(event) => setZoom(Number(event.target.value))}
          >
            {ZOOMS.map(({ pixels, name }) => (
              <NativeSelectOption key={pixels} value={pixels}>
                {name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Label>
        <div className="flex gap-1">
          <Button variant="outline" disabled={selected === undefined} onClick={() => stretch(-1)}>
            Shorter
          </Button>
          <Button variant="outline" disabled={selected === undefined} onClick={() => stretch(1)}>
            Longer
          </Button>
          <Button variant="outline" disabled={selected === undefined} onClick={remove}>
            Delete note
          </Button>
        </div>
        {faults.length > 0 && (
          <Button variant="destructive" onClick={showFault}>
            Cannot be played: {faults[0]?.problem}
            {faults.length > 1 && ` and ${faults.length - 1} more`}
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor={`${id}-amount`}>
          Generate again with
          <NativeSelect
            id={`${id}-amount`}
            value={amount}
            onChange={(event) => setAmount(Number(event.target.value))}
          >
            {AMOUNTS.map((option) => (
              <NativeSelectOption key={option.amount} value={option.amount}>
                {option.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Label>
        <Button
          variant="outline"
          disabled={generate.isPending}
          onClick={() => generate.mutate(true)}
        >
          Only what is visible
        </Button>
        <Button
          variant="outline"
          disabled={generate.isPending}
          onClick={() => generate.mutate(false)}
        >
          All of {level}
        </Button>
      </div>

      <p id={`${id}-help`} className="text-muted-foreground">
        Click to add a note, and drag to make a hold or a slide. Drag a note or its end to move it.
        Shift and a click let the selected hold go on to another lane. Space plays, and the arrow
        keys move the selected note. The top row is the left lane of the game.
      </p>
    </div>
  );
}
