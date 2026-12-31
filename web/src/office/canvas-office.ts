import {
  bossLook,
  drawActor,
  entry,
  phaseOf,
  stamp,
  surface,
  world,
  type Pen,
  type Placement,
  type Point,
} from '../pixel/art';
import { distance, free, height, route, width, type Seat } from './layout';
import { phaseFor, type Activity } from '../../../server/types';

export type OfficeState = {
  seats: Seat[];
  activity: Activity | null;
  talker?: string;
  locked: boolean;
  selected?: string;
  newIds: Set<string>;
  select: (id?: string) => void;
  talk: (id: string, shift: boolean) => void;
};

function background() {
  const g = surface(width, height);
  for (let j = 0; j < 20; j++)
    for (let x = -24 + 8 * (j % 2); x < width; x += 16) {
      const n = Math.abs((x * 541 + j * 131) ^ (x + j * 71)) % 12;
      stamp(g, 'tiles', `oak.${n}`, x, 119 + 16 * j);
    }
  for (const [key, x, y] of world.ground as Placement[]) stamp(g, 'tiles', key, x, y);
  for (const [key, x, y] of world.wall as Placement[]) stamp(g, 'interior', key, x, y);
  return g.canvas;
}

function workstation(g: Pen, desk: Placement, seat: Seat | undefined, state: OfficeState, time: number) {
  const [key, x, y] = desk;
  const [cx, cy] = entry('interior', key).chairOffset!;
  stamp(g, 'interior', key === 'desk.boss' ? 'chair.boss' : 'chair.desk', x + cx, y + cy);
  if (!seat) {
    stamp(g, 'interior', key, x, y);
    return;
  }
  const { employee, foot } = seat;
  const clock =
    time +
    ((employee.appearanceSeed + employee.appearance.hairId * 719 + employee.appearance.topId * 269) % 13017);
  const idle = clock % 16000;
  const stage = phaseFor(state.activity, employee.id);
  const talking = state.talker === employee.id;
  const pose =
    stage === 'stream' || stage==='tool'||stage==='testing'
      ? 'work'
      : stage === 'error'
        ? 'blocked'
        : stage === 'request'||stage==='reviewing'
          ? 'think'
          : stage
            ? 'seated'
            : talking
              ? 'talk'
              : idle < 1520
                ? 'coffee'
                : idle > 13700
                  ? 'phone'
                  : 'seated';
  const phase = phaseOf(pose, pose === 'blocked' ? clock % 2200 : clock);
  drawActor(g, foot, employee.appearance, pose, phase);
  stamp(g, 'interior', key, x, y);
  drawActor(g, foot, employee.appearance, pose, phase, true);
  if (stage === 'stream'||stage==='tool'||stage==='testing') {
    stamp(g, 'effects', `cursor.${phase}`, x + 16, y - 39);
    stamp(g, 'effects', `request.${phase}`, x - 9, y - 69);
  } else if (stage === 'queued'||stage==='paused'||stage==='approval') stamp(g, 'ui', 'status.queued', x - 9, y - 69);
  else if (stage || talking) {
    const effect = stage === 'replied'||stage==='verified' ? 'reply' :stage==='reviewing'?'request': (stage ?? 'speaking');
    stamp(g, 'effects', `${effect}.${phase}`, x - 9, y - 69);
  } else if (state.newIds.has(employee.id))
    stamp(g, 'effects', `arrival.${Math.floor(clock / 130) % 4}`, foot.x, foot.y - 28);
  return { employeeId: employee.id, stage: stage ?? 'idle', pose };
}

export function departureBackdrop(seats:Seat[],leaving:string){
  const g=background().getContext('2d')!;
  const state:OfficeState={seats,activity:null,locked:true,newIds:new Set(),select:()=>{},talk:()=>{}};
  const props=(world.objects as Placement[]).map(item=>({depth:item[2],draw:()=>stamp(g,'interior',...item)}));
  const desks=world.stations.map((place,index)=>{
    const seat=seats.find(item=>item.index===index-1);
    const desk=seat?.desk ?? place as Placement;
    return {depth:desk[2],draw:()=>workstation(g,desk,seat?.employee.id===leaving?undefined:seat,state,0)};
  });
  for(const layer of [...props,...desks].sort((a,b)=>a.depth-b.depth))layer.draw();
  return g.canvas;
}

export function mountOffice(canvas: HTMLCanvasElement, read: () => OfficeState) {
  const g = canvas.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  const floor = background();
  const boss = { x: 209, y: 227 };
  const keys = new Set<string>();
  let path: Point[] = [],
    hover: string | undefined,
    dir = 'south',
    elapsed = 0,
    walking = false;
  let last = performance.now(),
    frame = 0,
    painted = -Infinity,
    lastState: OfficeState | undefined;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const scenery = (world.objects as Placement[]).map(([name, x, y]) => ({
    depth: name === 'pot' || name === 'book' ? y + 55 : name === 'door.open' ? y + 28 : y,
    paint: () => stamp(g, 'interior', name, x, y),
  }));
  function paint(state: OfficeState, now: number) {
    const time = reduced.matches ? 0 : now;
    g.drawImage(floor, 0, 0);
    const layers = [...scenery];
    const work: Record<string, { stage: string; pose: string }> = {};
    world.stations.forEach((place, index) => {
      const seat = state.seats.find(item=>item.index===index-1);
      const desk = seat?.desk ?? (place as Placement);
      layers.push({ depth: desk[2], paint: () => {
        const frame = workstation(g, desk, seat, state, time);
        if (frame) work[frame.employeeId] = { stage: frame.stage, pose: frame.pose };
      } });
    });
    layers.push({
      depth: boss.y,
      paint: () => {
        stamp(g, 'interior', 'shadow', boss.x, boss.y);
        const pose = `${walking ? 'walk' : 'idle'}.${dir}`;
        drawActor(g, boss, bossLook, pose, phaseOf(pose, walking ? elapsed : time));
      },
    });
    layers.sort((a, b) => a.depth - b.depth).forEach((layer) => layer.paint());
    const beat = Math.floor(time / 240) % 4;
    stamp(g, 'effects', `steam.${beat}`, 63, 344);
    for (const seat of state.seats) {
      const { employee, foot } = seat;
      if (employee.id === state.selected || employee.id === hover) {
        stamp(g, 'effects', `selection.${beat}`, foot.x, foot.y - 5);
        if (!phaseFor(state.activity, employee.id) && state.talker !== employee.id)
          stamp(g, 'effects', `pointer.${beat}`, foot.x, foot.y - 46);
      }
    }
    const target = path.at(-1);
    if (target) stamp(g, 'effects', `target.${beat}`, target.x, target.y);
    canvas.dataset.boss = `${Math.round(boss.x)},${Math.round(boss.y)}`;
    canvas.dataset.motion = `${walking ? 'walk' : 'idle'}.${dir}`;
    canvas.dataset.seats = JSON.stringify(Object.fromEntries(state.seats.map(seat=>[seat.employee.id,seat.index])));
    const workState = JSON.stringify(work);
    if (canvas.dataset.work !== workState) canvas.dataset.work = workState;
  }
  function stop() {
    keys.clear();
    path = [];
    walking = false;
    hover = undefined;
    elapsed = 0;
    painted = -Infinity;
  }
  function down(e: KeyboardEvent) {
    if (
      e.isComposing ||
      read().locked ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      (e.target instanceof HTMLElement && e.target.closest('input,textarea,select,[contenteditable=true]'))
    )
      return;
    if (e.key === 'Escape') {
      stop();
      read().select();
      return;
    }
    if (e.key === ' ') {
      if (e.target instanceof HTMLButtonElement) return;
      e.preventDefault();
      if (e.repeat) return;
      const nearby = read()
        .seats.map((s) => ({ s, d: distance(s.target, boss) }))
        .sort((a, b) => a.d - b.d)[0];
      if (nearby && nearby.d < 46) {
        read().select(nearby.s.employee.id);
        read().talk(nearby.s.employee.id, e.shiftKey);
      }
      return;
    }
    if (!['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    path = [];
    keys.add(e.key);
    if (read().selected) read().select();
  }
  function up(e: KeyboardEvent) {
    keys.delete(e.key);
  }
  function coords(e: MouseEvent) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.x) * width) / rect.width,
      y: ((e.clientY - rect.y) * height) / rect.height,
    };
  }
  function hit(point: Point) {
    return read().seats.find(
      ({ desk: [, x, y] }) => Math.abs(point.x - x) < 40 && point.y >= y - 64 && point.y <= y + 3,
    );
  }
  function click(e: MouseEvent) {
    if (read().locked) return;
    canvas.focus({ preventScroll: true });
    const point = coords(e),
      seat = hit(point);
    path = route(boss, seat?.target ?? point);
    read().select(seat?.employee.id);
  }
  function over(e: MouseEvent) {
    const target = e.type === 'mouseleave' ? undefined : hit(coords(e));
    hover = target?.employee.id;
    canvas.style.cursor = hover ? 'pointer' : 'default';
    canvas.title = target?.employee.name ?? '';
  }
  function loop(now: number) {
    const dt = Math.min(Math.max(0, now - last), 42);
    last = now;
    const state = read();
    if ((state.locked && !lastState?.locked) || (lastState && state.seats !== lastState.seats)) stop();
    if (state.locked) {
      keys.clear();
      path = [];
    }
    const old = { ...boss },
      wasWalking = walking;
    let budget = dt * 0.155;
    const dx = Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'));
    const dy = Number(keys.has('ArrowDown')) - Number(keys.has('ArrowUp'));
    if (dx || dy) {
      dir = dx ? (dx < 0 ? 'west' : 'east') : dy < 0 ? 'north' : 'south';
      const mag = Math.hypot(dx, dy);
      while (budget > 0) {
        const step = Math.min(1, budget);
        budget -= step;
        if (free(boss.x + (step * dx) / mag, boss.y)) boss.x += (step * dx) / mag;
        if (free(boss.x, boss.y + (step * dy) / mag)) boss.y += (step * dy) / mag;
      }
    } else
      while (path.length && budget > 0) {
        const next = path[0],
          d = distance(next, boss);
        if (d <= budget) {
          Object.assign(boss, next);
          path.shift();
          budget -= d;
        } else {
          boss.x += ((next.x - boss.x) * budget) / d;
          boss.y += ((next.y - boss.y) * budget) / d;
          break;
        }
      }
    const vx = boss.x - old.x,
      vy = boss.y - old.y;
    walking = !!(vx || vy);
    if (walking) {
      dir = Math.abs(vx) > Math.abs(vy) ? (vx < 0 ? 'west' : 'east') : vy < 0 ? 'north' : 'south';
      elapsed += dt;
    } else elapsed = 0;
    if (walking || wasWalking || state !== lastState || now - painted >= 90) {
      paint(state, now);
      painted = now;
    }
    lastState = state;
    frame = requestAnimationFrame(loop);
  }
  const controller = new AbortController();
  const options = { signal: controller.signal };
  window.addEventListener('keydown', down, options);
  window.addEventListener('keyup', up, options);
  // Losing focus must release held keys. A click-to-walk route already has a fixed destination.
  window.addEventListener(
    'blur',
    () => {
      keys.clear();
      hover = undefined;
    },
    options,
  );
  canvas.addEventListener('click', click, options);
  canvas.addEventListener('mousemove', over, options);
  canvas.addEventListener('mouseleave', over, options);
  frame = requestAnimationFrame(loop);
  return () => {
    cancelAnimationFrame(frame);
    controller.abort();
  };
}
