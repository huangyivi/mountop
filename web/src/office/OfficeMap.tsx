import { useEffect, useRef } from 'react';
import { height, width } from './layout';
import { mountOffice, type OfficeState } from './canvas-office';
import { Portrait } from '../pixel/sprite';
import { roleLabel, phaseFor, phaseLabels } from '../../../server/types';

export function OfficeMap(
  props: OfficeState & { profile: (id: string) => void; brief: () => void; line: string; tasks:()=>void; depart:(id:string,show:boolean)=>void; hideDeparture:boolean },
) {
  const ref = useRef<HTMLCanvasElement>(null),
    state = useRef(props);
  state.current = props;
  useEffect(() => mountOffice(ref.current!, () => state.current), []);
  const selected = props.seats.find((s) => s.employee.id === props.selected);
  const employee = selected?.employee;
  const status = employee && phaseFor(props.activity, employee.id);
  const talker = props.seats.find((s) => s.employee.id === props.talker);
  return (
    <section className="stage">
      <canvas
        ref={ref}
        width={width}
        height={height}
        tabIndex={0}
        className="world"
        aria-label="高峰办公室，方向键移动，空格闲聊"
      />
      <span className="motto">勇攀高峰</span>
      {employee && selected && (
        <div
          className="context"
          style={{
            left: `${Math.min(78, Math.max(22, (selected.foot.x / width) * 100))}%`,
            top: `${((selected.desk[2] - 74) / height) * 100}%`,
          }}
        >
          <Portrait look={employee.appearance} />
          <div>
            <b title={employee.name}>{employee.name}</b>
            <small>
              {roleLabel[employee.role]} · {status ? phaseLabels[status] : '空闲'}
            </small>
          </div>
          <button onClick={() => props.profile(employee.id)}>档案</button>
          <button onClick={props.tasks}>工作与任务</button>
          <button onClick={() => props.talk(employee.id, false)}>闲聊</button>
          {employee.role === 'owner' && (
            <button className="primary" onClick={props.brief}>
              交代
            </button>
          )}
          <details className="departure-menu"><summary>离职</summary><div>
            <button onClick={()=>props.depart(employee.id,false)}>解除雇佣</button>
            {!props.hideDeparture&&<button className="departure-choice" onClick={()=>props.depart(employee.id,true)}><span className="departure-icon" aria-hidden="true"/>处决</button>}
          </div></details>
        </div>
      )}
      {props.line && talker && (
        <div
          className="speech"
          role="status"
          style={{
            left: `${Math.max(22, Math.min(78, (talker.foot.x / width) * 100))}%`,
            top: `${((talker.desk[2] - 62) / height) * 100}%`,
          }}
        >
          {props.line}
        </div>
      )}
    </section>
  );
}
