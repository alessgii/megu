import { catalog, art, data } from "../shared/catalog.ts";
import fs from "node:fs";
const list = [
  (await catalog("Frieren"))[0],
  ...(await catalog()),
  ...(await catalog("", true)).slice(0, 10),
];
fs.writeFileSync(data + "/discover.json", JSON.stringify(list));
for (let i = 0; i < list.length; i += 5)
  await Promise.all(list.slice(i, i + 5).map((a) => art(a)));
