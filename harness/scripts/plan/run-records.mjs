function pathIsAbsolute(value) {
  return value.startsWith("/") || value.startsWith("\\") || /^[A-Za-z]:/.test(value);
}

function validateJournalDir(journalDir) {
  if (typeof journalDir !== "string" || !journalDir.trim()) throw new Error("Invalid journal directory");
  if (pathIsAbsolute(journalDir)) throw new Error("Journal directory must stay inside the checkout");
  const parts = [];
  for (const part of journalDir.split(/[\\/]+/)) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (!parts.length) throw new Error("Journal directory must stay inside the checkout");
      parts.pop();
    } else {
      parts.push(part);
    }
  }
  return parts.join("/") || ".";
}

export async function collectRunRecords(task, root, read, profile, journalDir = "logs/herdr") {
  const directory = validateJournalDir(journalDir);
  const base = root + "/" + directory + "/";
  const folders = [];
  if (!profile || profile.legacyJournal) folders.push({path:base + task.id, profileId:null});
  if (profile) folders.push({path:base + "profiles/" + profile.id + "/" + task.id, profileId:profile.id});
  const groups = await Promise.all(folders.map(async ({path:folder, profileId}) => {
    const index = await read(folder + "/runs.json");
    if (!index) return [];
    const attempts = JSON.parse(index);
    if (!Array.isArray(attempts)) throw new Error("Invalid run index");
    return [...new Set(attempts)].map(id => ({id, folder, profileId}));
  }));
  return Promise.all(groups.flat().map(async ({id, folder, profileId}) => {
    if (typeof id !== "string" || !/^[a-z0-9][a-z0-9_-]{0,79}$/i.test(id)) throw new Error("Invalid run ID");
    const record = JSON.parse(await read(folder + "/" + id + "/run.json"));
    if (!record || record.task_id !== task.id || record.run_id !== id ||
        (record.profile_id ?? null) !== profileId) throw new Error("Run record mismatch");
    return record;
  }));
}
