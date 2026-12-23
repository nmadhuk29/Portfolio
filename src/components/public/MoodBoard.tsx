"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { HOME_SCROLL_KEY, RESTORE_HOME_SCROLL_KEY } from "@/components/public/Nav";
import { MediaImage } from "@/components/public/MediaImage";
import { preconnectReelHosts, ReelEmbed } from "@/components/public/ReelEmbed";
import { pageZoom } from "@/lib/page-zoom";
import { imageOrFallback, type FallbackImage } from "@/lib/placeholders";
import { PHOTO_VIEWER_SIZES, preloadViewerPhoto } from "@/lib/preload-image";
import { MediaViewer, type ViewerItem } from "@/components/public/MediaViewer";
import { type ReelKind, reelBadge, reelThumbnail, resolveReel } from "@/lib/reel";
import { sketchbookPages } from "@/lib/sketchbook-pages";
import { useWarmTarget } from "@/lib/use-warm-target";
import type { Contact, Room } from "@/schemas";

type MoodBoardProps = Readonly<{ data: Room; fallbackImage?: FallbackImage; contact: Contact }>;
type Position = Pick<Room["cards"][number], "fx" | "fy" | "rot">;
type RoomCard = Room["cards"][number];
type VideoCard = Extract<RoomCard, { type: "video" }>;
type Direction = "left" | "right" | "up" | "down";

const keyboardStep = 0.05;
const safeBoardPosition = (value: number) => Math.min(0.78, Math.max(0.02, value));

function getCardLabel(card: Room["cards"][number]) {
  switch (card.type) {
    case "polaroid":
    case "video":
      return card.caption.trim() || card.subCaption.trim() || card.tag;
    case "note":
    case "quote":
      return card.text;
    case "ig":
      return card.handle;
    case "tags":
      return card.kicker;
  }
}

/* The face of a reel card: the reel's own still where the link or upload brings
   one, the editor's chosen photo where they set one, and nothing at all
   otherwise. Resolved through the same helpers the work board uses, so a link
   pinned here behaves exactly as it does there - including a still that fails
   to load stepping aside instead of leaving a broken image on the card. */
function VideoCardFace({
  card,
  fallbackImage,
  eager,
}: {
  card: VideoCard;
  fallbackImage: FallbackImage;
  eager: boolean;
}) {
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const reel = resolveReel(card);
  const still = reelThumbnail(reel, failed);
  // The stand-in is not a still from this video, so it is decorative.
  const face = still
    ? {
        url: still,
        alt: card.image?.alt || (card.caption.trim() ? `Still from ${card.caption.trim()}` : ""),
      }
    : fallbackImage && !failed.has(fallbackImage.url)
      ? { url: fallbackImage.url, alt: "" }
      : null;

  return (
    <>
      {/* No still to show is the tint wash on its own - the card still reads
          as a reel through its label and play badge. */}
      <span className={`mood-card__image ${card.tint}`}>
        {face ? (
          <MediaImage
            key={face.url}
            src={face.url}
            alt={face.alt}
            fill
            sizes="220px"
            eager={eager}
            onError={() => setFailed((current) => new Set(current).add(face.url))}
          />
        ) : null}
        <span className="mood-card__image-label">{card.tag}</span>
        <span className="mood-card__play" aria-hidden="true">
          {reelBadge(reel.kind)}
        </span>
      </span>
      <b>{card.caption}</b>
      <small>{card.subCaption}</small>
    </>
  );
}

function cardContent(card: Room["cards"][number], fallbackImage: FallbackImage, eager = false) {
  switch (card.type) {
    case "video":
      return <VideoCardFace card={card} fallbackImage={fallbackImage} eager={eager} />;
    case "polaroid": {
      const image = imageOrFallback(card.image, fallbackImage, card.caption);

      return (
        <>
          <span className={`mood-card__image ${card.tint}`}>
            {image ? (
              <MediaImage src={image.url} alt={image.alt} fill sizes="220px" eager={eager} />
            ) : null}
            <span className="mood-card__image-label">{card.tag}</span>
          </span>
          <b>{card.caption}</b>
          <small>{card.subCaption}</small>
        </>
      );
    }
    case "note":
      return (
        <>
          <small>{card.kicker}</small>
          <b>{card.text}</b>
        </>
      );
    case "quote":
      return (
        <>
          <blockquote>&quot;{card.text}&quot;</blockquote>
          <small>- {card.attribution}</small>
        </>
      );
    case "ig":
      return (
        <>
          <b>{card.handle}</b>
          <span className="mood-card__tiles">
            {card.tiles.map((tile, index) => (
              <i className={tile} key={`${tile}-${index}`} />
            ))}
          </span>
          <a href={card.ctaHref} target="_blank" rel="noreferrer">
            {card.ctaLabel}
          </a>
        </>
      );
    case "tags":
      return (
        <>
          <small>{card.kicker}</small>
          <span className="mood-card__tags">
            {card.tags.map((tag) => (
              <i className={tag.tint} key={tag.label}>
                {tag.label}
              </i>
            ))}
          </span>
        </>
      );
  }
}

type ViewableCard = VideoCard | Extract<RoomCard, { type: "polaroid" }>;

function outboundLabel(kind: ReelKind) {
  if (kind === "instagram") return "Watch on Instagram";
  if (kind === "youtube") return "Watch on YouTube";
  if (kind === "linkedin") return "View on LinkedIn";
  return "Open original";
}

/* A card's text for the viewer's panel and its "Up next" card. */
function viewerItem(card: ViewableCard, fallbackImage: FallbackImage): ViewerItem {
  const base = { title: card.caption, subtitle: card.subCaption };
  if (card.type === "polaroid") {
    const photo = imageOrFallback(card.image, fallbackImage, card.caption);
    return { ...base, kind: "photo", thumbnail: photo?.url ?? null };
  }
  const reel = resolveReel(card);
  return {
    ...base,
    kind: reel.kind,
    thumbnail: reel.thumbnail,
    cta: card.href ? { href: card.href, label: outboundLabel(reel.kind) } : null,
  };
}

/* Opens whatever a card holds, full size: a reel plays in place, a photo is shown whole. */
function cardMedia(card: ViewableCard, fallbackImage: FallbackImage) {
  if (card.type === "polaroid") {
    const photo = imageOrFallback(card.image, fallbackImage, card.caption);
    return photo ? (
      // Nominal size only: the CSS lets the photo take its own natural shape.
      <MediaImage
        src={photo.url}
        alt={photo.alt}
        width={1600}
        height={1200}
        sizes={PHOTO_VIEWER_SIZES}
      />
    ) : null;
  }
  const reel = resolveReel(card);
  if (reel.file) {
    return (
      <video
        key={reel.file}
        src={reel.file}
        poster={reel.poster ?? undefined}
        controls
        autoPlay
        playsInline
      />
    );
  }
  if (reel.embed) {
    return (
      <ReelEmbed
        key={reel.embed}
        src={reel.embed}
        title={`${getCardLabel(card)} video`}
        allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; web-share"
        still={reel.thumbnail}
        stillSizes="220px"
      />
    );
  }
  return (
    <div className="mood-player__unavailable">
      <span>This card has no video that can play here yet.</span>
    </div>
  );
}

type SketchbookProps = Readonly<{
  cards: RoomCard[];
  fallbackImage: FallbackImage;
  isViewable: (card: RoomCard) => card is ViewableCard;
  onOpen: (card: ViewableCard) => void;
  onPrepare: (card: RoomCard, pointerType?: string) => void;
  onLeave: () => void;
}>;

/* Phones get the board as a spiral sketchbook instead (mobile.css): the same cards,
   a few to a page, one page turned at a time by swiping or the arrows. */
function Sketchbook({
  cards,
  fallbackImage,
  isViewable,
  onOpen,
  onPrepare,
  onLeave,
}: SketchbookProps) {
  const bookRef = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);
  const pages = sketchbookPages(cards);

  function turnTo(index: number) {
    const book = bookRef.current;
    if (book) book.scrollTo({ left: index * book.clientWidth, behavior: "smooth" });
  }

  return (
    <section className="wrap sketchbook" aria-label="Sketchbook">
      <div
        className="sketchbook__pages"
        ref={bookRef}
        onScroll={(event) =>
          setCurrent(Math.round(event.currentTarget.scrollLeft / event.currentTarget.clientWidth))
        }
      >
        {pages.map((page, pageIndex) => (
          <div className="sketchbook__page" key={page[0]!.id}>
            {page.map((card) => {
              const viewable = isViewable(card);
              const label = getCardLabel(card);
              return (
                <div
                  key={card.id}
                  className={`mood-card mood-card--${card.type} mood-card--${card.pinType} sketchbook__card ${viewable ? "is-viewable" : ""}`}
                  style={{ rotate: `${card.rot / 2}deg` }}
                  onClick={viewable ? () => onOpen(card) : undefined}
                  // A touch fires this as the finger lands, a beat before its click.
                  onPointerEnter={(event) => onPrepare(card, event.pointerType)}
                  onFocus={() => onPrepare(card)}
                  onPointerLeave={onLeave}
                  onBlur={onLeave}
                  onKeyDown={
                    viewable
                      ? (event) => {
                          if (event.key !== "Enter" && event.key !== " ") return;
                          event.preventDefault();
                          onOpen(card);
                        }
                      : undefined
                  }
                  tabIndex={viewable ? 0 : undefined}
                  role={viewable ? "button" : undefined}
                  aria-label={
                    viewable ? `${card.type === "video" ? "Play" : "View"} ${label}` : undefined
                  }
                >
                  {/* The first page is what a phone opens on. A desktop hides the book but shows the
                      same pictures on its board, so nothing extra is fetched there. */}
                  {cardContent(card, fallbackImage, pageIndex === 0)}
                </div>
              );
            })}
            <span className="sketchbook__folio">
              p. {pageIndex + 1} / {pages.length}
            </span>
          </div>
        ))}
      </div>
      {pages.length > 1 ? (
        <div className="sketchbook__nav">
          <button
            type="button"
            aria-label="Previous page"
            disabled={current === 0}
            onClick={() => turnTo(current - 1)}
          >
            <span aria-hidden="true">&larr;</span>
          </button>
          <span className="sketchbook__dots" aria-hidden="true">
            {pages.map((page, index) => (
              <i key={page[0]!.id} className={index === current ? "is-current" : undefined} />
            ))}
          </span>
          <button
            type="button"
            aria-label="Next page"
            disabled={current === pages.length - 1}
            onClick={() => turnTo(current + 1)}
          >
            <span aria-hidden="true">&rarr;</span>
          </button>
        </div>
      ) : null}
    </section>
  );
}

export function MoodBoard({ data, fallbackImage = null, contact }: MoodBoardProps) {
  preconnectReelHosts();
  const router = useRouter();
  const boardRef = useRef<HTMLDivElement>(null);
  // The board and card geometry is measured once per drag; re-measuring on
  // every pointer move forced a layout on each event.
  const dragRef = useRef<{
    id: string;
    node: HTMLDivElement;
    grabX: number;
    grabY: number;
    fx: number;
    fy: number;
    rot: number;
    zoom: number;
    boardLeft: number;
    boardTop: number;
    boardWidth: number;
    boardHeight: number;
    cardWidth: number;
    cardHeight: number;
    grabStartX: number;
    grabStartY: number;
    moved: boolean;
  } | null>(null);
  /* Only the cards someone has actually moved live in state. Every other card
     reads its place straight off the data, so a card added, removed or renamed
     in the studio never leaves a hole here for the board to trip over. */
  const [positions, setPositions] = useState<Record<string, Position>>({});
  const positionOf = (card: Room["cards"][number]) =>
    positions[card.id] ?? { fx: card.fx, fy: card.fy, rot: card.rot };
  const [dragged, setDragged] = useState<string | null>(null);
  const [playing, setPlaying] = useState<ViewableCard | null>(null);
  /* The reel card under the pointer or focus. Its viewer mounts hidden so the player
     boots while the visitor is still deciding; the click only has to show it. */
  const {
    warm,
    warmSoon,
    cancel: cancelWarm,
    clear: clearWarm,
  } = useWarmTarget<VideoCard>((card) => card.id);
  /* A card is dragged and clicked with the same button, and the click lands after
     the drag has finished. Without this the pop-up opened every time a reel card
     was moved. */
  const draggedRatherThanClicked = useRef(false);
  const [moveAnnouncement, setMoveAnnouncement] = useState("");
  const canReposition = data.allowDrag;

  const resetCards = useCallback(() => setPositions({}), []);
  /* Cards are dealt one to a cell of a notional grid, which cell they get
     decided at random, and then jogged about inside it. Drawing each position
     at random instead piles three cards into one corner and leaves a hole
     beside it - the clumping a shuffle is meant to undo. */
  const shuffleCards = useCallback(() => {
    const columns = Math.ceil(Math.sqrt(data.cards.length));
    const rows = Math.ceil(data.cards.length / columns);
    const cells = data.cards.map((_, index) => index);

    for (let index = cells.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(Math.random() * (index + 1));
      [cells[index], cells[swap]] = [cells[swap]!, cells[index]!];
    }

    setPositions(
      Object.fromEntries(
        data.cards.map((card, index) => {
          const cell = cells[index]!;
          const jog = (place: number, count: number) =>
            0.04 + ((place + 0.15 + Math.random() * 0.7) / count) * 0.66;

          return [
            card.id,
            {
              fx: jog(cell % columns, columns),
              fy: jog(Math.floor(cell / columns), rows),
              rot: -6 + Math.random() * 12,
            },
          ];
        }),
      ),
    );
  }, [data.cards]);

  // Deals a fresh layout every time the room is opened, instead of reusing
  // whatever fx/fy the cards were last saved with.
  useEffect(() => {
    // Random positions can only be drawn after hydration, or server and client markup disagree.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    shuffleCards();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!playing) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [playing]);

  useEffect(() => {
    const endDrag = () => {
      const drag = dragRef.current;
      // Without this guard every pointerup anywhere on the page rebuilt the
      // whole position map and re-rendered the board.
      if (!drag) return;

      setPositions((current) => ({
        ...current,
        [drag.id]: {
          rot: drag.rot,
          fx: safeBoardPosition(drag.fx),
          fy: safeBoardPosition(drag.fy),
        },
      }));
      draggedRatherThanClicked.current = drag.moved;
      dragRef.current = null;
      setDragged(null);
    };
    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);
    return () => {
      window.removeEventListener("pointerup", endDrag);
      window.removeEventListener("pointercancel", endDrag);
    };
  }, []);

  function pointerDown(event: React.PointerEvent<HTMLDivElement>, id: string) {
    const board = boardRef.current;
    const boardCard = data.cards.find((entry) => entry.id === id);
    const position = boardCard ? positionOf(boardCard) : undefined;
    if (!canReposition || !board || !position) return;
    const card = event.currentTarget;
    const rect = card.getBoundingClientRect();
    const boardRect = board.getBoundingClientRect();
    // Rects and the pointer are in screen pixels; the board's own sizes are not zoomed.
    const zoom = pageZoom(board);
    dragRef.current = {
      id,
      node: card,
      grabX: (event.clientX - rect.left) / zoom,
      grabY: (event.clientY - rect.top) / zoom,
      fx: position.fx,
      fy: position.fy,
      rot: position.rot,
      zoom,
      boardLeft: boardRect.left,
      boardTop: boardRect.top,
      boardWidth: board.clientWidth,
      boardHeight: board.clientHeight,
      cardWidth: card.offsetWidth,
      cardHeight: card.offsetHeight,
      grabStartX: (rect.left - boardRect.left) / zoom,
      grabStartY: (rect.top - boardRect.top) / zoom,
      moved: false,
    };
    setDragged(id);
    card.setPointerCapture(event.pointerId);
  }

  // Positioned directly on the node while dragging, then committed to state on
  // pointerup: routing every move through state re-rendered all board cards.
  function pointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag) return;
    // Kept fully inside the board: the board clips overflow, so any overhang
    // here was invisible anyway - it just cut the card off mid-drag.
    const x = Math.max(
      0,
      Math.min(
        drag.boardWidth - drag.cardWidth,
        (event.clientX - drag.boardLeft) / drag.zoom - drag.grabX,
      ),
    );
    const y = Math.max(
      0,
      Math.min(
        drag.boardHeight - drag.cardHeight,
        (event.clientY - drag.boardTop) / drag.zoom - drag.grabY,
      ),
    );
    if (Math.abs(x - drag.grabStartX) + Math.abs(y - drag.grabStartY) > 4) drag.moved = true;
    drag.fx = x / Math.max(1, drag.boardWidth);
    drag.fy = y / Math.max(1, drag.boardHeight);
    drag.node.style.left = `${drag.fx * 100}%`;
    drag.node.style.top = `${drag.fy * 100}%`;
  }

  function moveCardByKeyboard(
    event: React.KeyboardEvent<HTMLDivElement>,
    id: string,
    label: string,
  ) {
    if (!canReposition || event.target !== event.currentTarget) return;

    const movement: Record<string, Readonly<{ direction: Direction; fx: number; fy: number }>> = {
      ArrowLeft: { direction: "left", fx: -keyboardStep, fy: 0 },
      ArrowRight: { direction: "right", fx: keyboardStep, fy: 0 },
      ArrowUp: { direction: "up", fx: 0, fy: -keyboardStep },
      ArrowDown: { direction: "down", fx: 0, fy: keyboardStep },
    };
    const nextMovement = movement[event.key];

    if (!nextMovement) return;

    const card = data.cards.find((entry) => entry.id === id);
    if (!card) return;

    event.preventDefault();
    setPositions((current) => {
      const base = current[id] ?? { fx: card.fx, fy: card.fy, rot: card.rot };
      return {
        ...current,
        [id]: {
          rot: base.rot,
          fx: safeBoardPosition(base.fx + nextMovement.fx),
          fy: safeBoardPosition(base.fy + nextMovement.fy),
        },
      };
    });
    setMoveAnnouncement(`Moved ${label} ${nextMovement.direction}.`);
  }

  const isViewable = (card: RoomCard): card is ViewableCard =>
    card.type === "video" ||
    (card.type === "polaroid" && !!imageOrFallback(card.image, fallbackImage, card.caption));

  /* Gets a card's pop-up ready before it is clicked: a photo is downloaded, an embedded
     player is booted in a hidden viewer. Uploads are left alone - their file plays
     from the first bytes anyway. `pointerType` is omitted for keyboard focus. */
  function prepareCard(card: RoomCard, pointerType?: string) {
    if (card.type === "video") {
      if (resolveReel(card).embed) warmSoon(card, pointerType);
      return;
    }
    if (card.type !== "polaroid") return;
    const photo = imageOrFallback(card.image, fallbackImage, card.caption);
    if (photo) preloadViewerPhoto(photo.url);
  }

  function closeViewer() {
    setPlaying(null);
    // Hiding a player that is playing would leave its sound running, so it goes too.
    clearWarm();
  }

  const viewable = data.cards.filter(isViewable);
  const shown = playing ?? warm;
  const playingIndex = shown ? viewable.findIndex((card) => card.id === shown.id) : -1;
  const stepPlaying = (direction: 1 | -1) =>
    setPlaying(viewable[(playingIndex + direction + viewable.length) % viewable.length] ?? null);

  function openCard(card: RoomCard) {
    if (!isViewable(card)) return;
    if (draggedRatherThanClicked.current) {
      draggedRatherThanClicked.current = false;
      return;
    }
    setPlaying(card);
  }

  /* Hands the landing page the spot it should land back on, saved by Nav while
     the visitor was there; arriving directly (a shared link, a refresh) leaves
     nothing saved, so the landing page opens on the hero as usual. */
  function goHome() {
    const savedScroll = sessionStorage.getItem(HOME_SCROLL_KEY);
    if (savedScroll) sessionStorage.setItem(RESTORE_HOME_SCROLL_KEY, savedScroll);
    router.push("/");
  }

  return (
    <main className="room-page">
      <section className="room-hero">
        <div className="wrap">
          <span className="slate">{data.eyebrow}</span>
          <h1>{data.title}</h1>
          <p>{data.intro}</p>
          {data.showShuffle ? (
            <div>
              <button type="button" onClick={shuffleCards}>
                {data.shuffleLabel}
              </button>
              <button type="button" onClick={resetCards}>
                {data.resetLabel}
              </button>
            </div>
          ) : null}
        </div>
      </section>
      <section className="wrap room-board">
        <div className="mood-board" ref={boardRef}>
          <p className="sr-only" id="mood-board-instructions">
            On larger screens, focus a card and use the arrow keys to reposition it.
          </p>
          <p className="sr-only" aria-live="polite" aria-atomic="true">
            {moveAnnouncement}
          </p>
          {data.cards.map((card) => {
            const position = positionOf(card);
            const label = getCardLabel(card);
            const viewable = isViewable(card);
            return (
              <div
                key={card.id}
                className={`mood-card mood-card--${card.type} mood-card--${card.pinType} ${viewable ? "is-viewable" : ""} ${dragged === card.id ? "is-dragging" : ""}`}
                style={{
                  left: `${position.fx * 100}%`,
                  top: `${position.fy * 100}%`,
                  rotate: `${position.rot}deg`,
                }}
                onPointerDown={(event) => pointerDown(event, card.id)}
                // Fires on hover, and on a touch before its click.
                onPointerEnter={(event) => prepareCard(card, event.pointerType)}
                onFocus={() => prepareCard(card)}
                onPointerLeave={cancelWarm}
                onBlur={cancelWarm}
                onPointerMove={pointerMove}
                onClick={() => openCard(card)}
                onKeyDown={(event) => {
                  if (viewable && (event.key === "Enter" || event.key === " ")) {
                    event.preventDefault();
                    setPlaying(card);
                    return;
                  }
                  moveCardByKeyboard(event, card.id, label);
                }}
                tabIndex={canReposition || viewable ? 0 : undefined}
                role={viewable ? "button" : canReposition ? "group" : undefined}
                aria-label={
                  viewable
                    ? `${card.type === "video" ? "Play" : "View"} ${label}`
                    : canReposition
                      ? `Reposition ${label}`
                      : undefined
                }
                aria-describedby={canReposition ? "mood-board-instructions" : undefined}
                aria-roledescription={canReposition ? "draggable card" : undefined}
              >
                {cardContent(card, fallbackImage)}
              </div>
            );
          })}
        </div>
      </section>
      <Sketchbook
        cards={data.cards}
        fallbackImage={fallbackImage}
        isViewable={isViewable}
        onOpen={setPlaying}
        onPrepare={prepareCard}
        onLeave={cancelWarm}
      />
      {shown && playingIndex >= 0 ? (
        <MediaViewer
          warming={!playing}
          item={viewerItem(shown, fallbackImage)}
          next={
            viewable.length > 1
              ? viewerItem(viewable[(playingIndex + 1) % viewable.length]!, fallbackImage)
              : null
          }
          index={playingIndex}
          total={viewable.length}
          onStep={stepPlaying}
          onClose={closeViewer}
        >
          {cardMedia(shown, fallbackImage)}
        </MediaViewer>
      ) : null}
      <section className="room-close">
        <span className="slate">{data.closeEyebrow}</span>
        <h2>{data.closeHeading}</h2>
        <div className="room-close__actions">
          <button type="button" className="drawing-teaser__link" onClick={goHome}>
            {data.closeCtaLabel} <span aria-hidden="true">&larr;</span>
          </button>
          <a
            className="drawing-teaser__link"
            href={`mailto:${contact.email}?subject=Project%20enquiry`}
          >
            {contact.projectCtaLabel} <span aria-hidden="true">&rarr;</span>
          </a>
        </div>
      </section>
    </main>
  );
}
