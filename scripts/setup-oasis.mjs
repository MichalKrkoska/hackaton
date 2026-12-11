import { writeFile } from "node:fs/promises";
import { roles } from "../app/base44/shared/creative/agents.js";
import { oasisRequest } from "../app/base44/shared/creative/oasis.js";

const apiKey = process.env.OASIS_API_KEY;

async function setup() {
  if (!apiKey) throw new Error("Set OASIS_API_KEY in .env.local first.");
  const workspace = await oasisRequest(apiKey, "/me/organization");
  if (!workspace.org_id) throw new Error("Oasis did not return a workspace ID.");
  const path = `/organizations/${encodeURIComponent(workspace.org_id)}`;
  const [agents, rooms] = await Promise.all([
    oasisRequest(apiKey, path + "/agents"),
    oasisRequest(apiKey, path + "/rooms"),
  ]);
  const entries = [];
  for (const [role, { name, instruction }] of Object.entries(roles)) {
    const agent = agents.find((entry) => entry.name === name) ?? await oasisRequest(apiKey, path + "/agents", {
      name, agent_role: name, system_prompt: instruction, enable_memory_recall: false,
    });
    const room = rooms.find((candidate) =>
      candidate.name === name && candidate.visibility === "private" &&
      candidate.agent_participants?.includes(agent.agent_id)
    ) ?? await oasisRequest(apiKey, path + "/rooms", {
      name, visibility: "private", agent_participants: [agent.agent_id],
    });
    if (!room.agent_participants?.includes(agent.agent_id)) {
      throw new Error(`The Oasis room does not contain ${name}.`);
    }
    const label = `OASIS_${role.toUpperCase()}`;
    entries.push(`${label}_ID=${agent.agent_id}`, `${label}_ROOM_ID=${room.id}`);
    console.log(`Verified "${name}" in its private Oasis room.`);
  }
  await writeFile(".env.oasis", `OASIS_API_KEY=${apiKey}\n${entries.join("\n")}\n`, { mode: 0o600 });
}

try {
  await setup();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
