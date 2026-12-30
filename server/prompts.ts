import type { Employee, Role } from './types.js';
import { roleLabel } from './types.js';

export const hireSystemPrompt = `你在为一家公司写三份详细入职档案。只输出一个 JSON 数组，不要 Markdown，不要解释。
数组恰好 3 项。每项字段：
- name：虚构的英文姓名，名在前，姓在后。不要用中文名
- gender：虚构员工自述性别，可填女、男、非二元或未注明。独立于职位、技能和长相。不要在其他字段重复性别或外貌设定。
- persona：性格，40 到 70 个字，写出说话方式和处事习惯
- style：工作风格，40 到 70 个字
- background：履历，80 到 140 个字，要有年限、做过的产品和一件具体的事
- strengths：字符串数组，恰好 3 项，每项不超过 16 个字，是这个职位用得上的专长
- systemPrompt：第二人称工作说明，160 到 260 个字，写明职责、交付方式、不越界的地方
- appearanceSeed：0 到 2147483647 的整数，三项彼此不同
三个人的履历和专长必须明显不同，不能都在喊口号。`;

export function hireUserPrompt(role: Role, takenNames: string[] = []): string {
  const taken = takenNames.length
    ? `这些名字已经在职，不能再用，也不能只改一个字：${takenNames.join('、')}。`
    : '';
  return `公司中文名是高峰，品牌名是 Mountop。老板叫高峰，只跟技术 owner 对接。办公室文化是勇攀高峰。这次招的职位是${roleLabel[role]}。三个人都得像能干这个职位，姓名、履历、专长都不能重复。${taken}不要提到任何其他产品或工作台。`;
}

export function workSystemPrompt(
  employee: Pick<Employee, 'systemPrompt' | 'role'>,
  staff: string[],
): string {
  const roster = staff.length ? staff.join('、') : '还没有下属';
  if (employee.role === 'owner') {
    return `${employee.systemPrompt.trim()}

你是高峰的技术 owner。老板高峰只跟你对接。你只能生成文字，无法读取或修改文件、执行测试。区分计划和已完成的工作。在职下属：${roster}。
老板交代一件事后，你用中文回复两段：先用两三句说明你怎么拆；然后另起一行，只输出一个 JSON 数组，把活派给下属。每项是 {"employeeId":"下属id","task":"交给他的一句话"}。没有合适的人就输出 []。不要给老板派活。`;
  }
  return `${employee.systemPrompt.trim()}

你是高峰的${roleLabel[employee.role]}，只对技术 owner 汇报。你只能生成文字，无法读取或修改文件、执行测试。用中文短回复，说你负责的那一块怎么做。不直接称呼老板。`;
}
