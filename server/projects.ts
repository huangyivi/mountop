import type { SqlDatabase } from './db.js';
import { makeId } from './ids.js';
import type { ChatMessage, Project } from './types.js';

interface ProjectRow {
  id: string;
  name: string;
  brief: string;
  folder: string;
  created_at: string;
}
interface MessageRow {
  id: string;
  project_id: string;
  employee_id: string;
  role: ChatMessage['role'];
  body: string;
  created_at: string;
  attachments: string | null;
}

export function listProjects(db: SqlDatabase): Project[] {
  const rows = db.all<ProjectRow>(`SELECT * FROM projects ORDER BY created_at ASC`);
  return rows.map(toProject);
}

export function createProject(
  db: SqlDatabase,
  name: string,
  folder: string,
  brief = '',
  now = new Date(),
): Project {
  const project: Project = {
    id: makeId('prj'),
    name: name.trim(),
    brief: brief.trim(),
    folder: folder.trim(),
    createdAt: now.toISOString(),
  };
  if (!project.name) throw new Error('项目名不能为空');
  if (!project.folder.startsWith('/')) throw new Error('先选一个本地文件夹');
  db.run(
    `INSERT INTO projects (id, name, brief, folder, created_at) VALUES (?, ?, ?, ?, ?)`,
    project.id,
    project.name,
    project.brief,
    project.folder,
    project.createdAt,
  );
  return project;
}

export function listMessages(db: SqlDatabase, projectId: string, employeeId?: string): ChatMessage[] {
  const rows = employeeId
    ? db.all<MessageRow>(
        `SELECT * FROM messages WHERE project_id = ? AND employee_id = ? ORDER BY created_at, rowid`,
        projectId,
        employeeId,
      )
    : db.all<MessageRow>(`SELECT * FROM messages WHERE project_id = ? ORDER BY created_at, rowid`, projectId);
  return rows.map(toMessage);
}

export function recentThread(
  db: SqlDatabase,
  projectId: string,
  employeeId: string,
  limit = 12,
): ChatMessage[] {
  const rows = db.all<MessageRow>(
    `
    SELECT * FROM messages WHERE project_id = ? AND employee_id = ?
    ORDER BY created_at DESC, rowid DESC LIMIT ?
  `,
    projectId,
    employeeId,
    limit,
  );
  return rows.reverse().map(toMessage);
}

export function insertMessage(
  db: SqlDatabase,
  input: Omit<ChatMessage, 'id' | 'createdAt'>,
  now = new Date(),
): ChatMessage {
  const message: ChatMessage = { ...input, id: makeId('msg'), createdAt: now.toISOString() };
  db.run(
    `
    INSERT INTO messages (id, project_id, employee_id, role, body, created_at, attachments)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `,
    message.id,
    message.projectId,
    message.employeeId,
    message.role,
    message.body,
    message.createdAt,
    message.attachments?.length ? JSON.stringify(message.attachments) : null,
  );
  return message;
}

function toProject(row: ProjectRow): Project {
  return {
    id: row.id,
    name: row.name,
    brief: row.brief,
    folder: row.folder ?? '',
    createdAt: row.created_at,
  };
}

function toMessage(row: MessageRow): ChatMessage {
  return {
    id: row.id,
    projectId: row.project_id,
    employeeId: row.employee_id,
    role: row.role,
    body: row.body,
    createdAt: row.created_at,
    ...(row.attachments ? { attachments:JSON.parse(row.attachments) } : {}),
  };
}
