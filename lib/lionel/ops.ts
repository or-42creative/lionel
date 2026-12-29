/**
 * כל השינויים בליונל כפעולה אחת: { op, ...פרמטרים }.
 * האתר, הווידג'ט והתוסף בג'ימייל שולחים לכאן דרך /api/lionel.
 */
import * as lionel from "./service";
import { LionelError } from "./service";
import { acceptInvite, createInvite, createOrg, orgEmails, orgMembers, removeFromOrg, setOrgDomain } from "./identity";
import type { LionelSpace } from "./types";
import type { Via } from "./agents";
import { logTask } from "./taskLog";
import { buyItem, equip, gameBoard, gameState, openChest, ownedOf, setEnabled, usePotion } from "./gameServer";
import type { ItemId, LookKind } from "./game";

export type OpBody = { op: string } & Record<string, unknown>;

export async function runOp(email: string, b: OpBody, via: Via = "manual"): Promise<unknown> {
  const s = (k: string) => (typeof b[k] === "string" ? (b[k] as string) : "");
  const space = (k = "space"): LionelSpace => (s(k) === "private" ? "private" : "work");
  const logged = async <T>(action: string, result: T, tech = false) => {
    await logTask(email, via, s("id"), action, { tech });
    return result;
  };
  switch (b.op) {
    // משימות
    case "createTask":
      return lionel.createTask(email, b.task as lionel.TaskInput, via);
    case "updateTask":
      return (await lionel.updateTaskLogged(email, via, s("id"), b.patch as lionel.TaskInput)).task;
    case "completeTask": {
      const res = await lionel.completeTask(email, s("id"), s("today") || undefined);
      // חוזרת מסומנת כל יום: השורות שלה מקופלות
      return logged("done", res, !!res.task.recur);
    }
    case "wontTask":
      // "לא יקרה": נסגרת בלי להיספר. חוזרת תחזור במופע הבא
      return logged("wont", await lionel.completeTask(email, s("id"), s("today") || undefined, true));
    case "uncompleteTask":
      return logged("reopen", await lionel.uncompleteTask(email, s("id")));
    case "taskHistory":
      return lionel.taskLog(email, s("id"));
    case "addLog":
      return lionel.addLog(email, via, s("id"), b.text, b.pinned === true);
    case "editLog":
      return lionel.editLog(email, s("id"), b.text);
    case "pinLog":
      return lionel.pinLog(email, s("id"), b.pinned !== false);
    case "taskSource":
      return lionel.getSource(email, s("id"));
    case "undoDone":
      return lionel.undoDone(email, s("id"));
    // מצב גיימינג
    case "setGameMode":
      await setEnabled(email, b.enabled === true);
      return { ok: true };
    // ארגון
    case "createOrg":
      return createOrg(email, s("name"));
    case "orgMembers":
      return orgMembers(email);
    case "createInvite":
      return createInvite(email);
    case "acceptInvite":
      return acceptInvite(email, s("token"));
    case "removeFromOrg":
      await removeFromOrg(email, s("email"));
      return { ok: true };
    case "leaveOrg":
      await removeFromOrg(email, email);
      return { ok: true };
    case "setOrgDomain":
      await setOrgDomain(email, s("domain") || null);
      return { ok: true };
    case "gameState":
      return gameState(email);
    case "gameBoard":
      return gameBoard(email, lionel.namesFor, await orgEmails(email));
    case "openChest":
      return openChest(email);
    case "shop":
      return { owned: await ownedOf(email) };
    case "buyItem":
      return buyItem(email, s("kind") as LookKind, s("id"));
    case "equip":
      return equip(email, s("kind") as LookKind, s("id") || null);
    case "usePotion":
      return usePotion(email, s("item") as ItemId);
    case "handoffTask":
      return lionel.handoffTask(email, s("id"), s("to"), s("message") || null);
    case "cancelHandoff":
      return lionel.cancelHandoff(email, s("id"));
    case "respondHandoff":
      return lionel.respondHandoff(email, s("id"), b.accept === true, s("reply") || null);
    case "markRead":
      return lionel.markRead(email, Array.isArray(b.ids) ? (b.ids as unknown[]).map(String) : undefined);
    case "deleteTask":
      await lionel.deleteTask(email, s("id"));
      return logged("delete", { ok: true });
    case "duplicateTask":
      return lionel.duplicateTask(email, s("id"));
    case "archiveTask":
      return logged(b.archived !== false ? "archive" : "restore", await lionel.archiveTask(email, s("id"), b.archived !== false));
    case "mergeTasks":
      return lionel.mergeTasks(email, b.ids as string[]);
    // רשימות
    case "createList":
      return lionel.createList(email, s("name"), s("kind") === "shopping" ? "shopping" : "tasks", space());
    case "setListEmoji":
      await lionel.setListEmoji(email, s("id"), s("emoji") || null);
      return { ok: true };
    case "reorderLists":
      await lionel.reorderLists(email, b.ids as string[]);
      return { ok: true };
    case "renameList":
      await lionel.renameList(email, s("id"), s("name"));
      return { ok: true };
    case "deleteList":
      await lionel.deleteList(email, s("id"));
      return { ok: true };
    case "duplicateList":
      return lionel.duplicateList(email, s("id"), s("name"));
    case "mergeLists":
      await lionel.mergeLists(email, s("id"), s("into"));
      return { ok: true };
    case "archiveList":
      await lionel.archiveList(email, s("id"), b.archived !== false);
      return { ok: true };
    case "setListSpace":
      await lionel.setListSpace(email, s("id"), space());
      return { ok: true };
    case "addMember":
      await lionel.addMember(email, s("id"), s("email"));
      return { ok: true };
    case "removeMember":
      await lionel.removeMember(email, s("id"), s("email"));
      return { ok: true };
    case "clearDone":
      await lionel.clearDone(email, s("id"));
      return { ok: true };
    // לתוסף ולווידג'ט
    case "today":
      return lionel.todayForWidget(email, space(), 30);
    default:
      throw new LionelError(400, "פעולה לא מוכרת");
  }
}
