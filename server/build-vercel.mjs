import { build } from "rolldown";

await build({
  input: "server/vercel.ts",
  platform: "node",
  external: (id) => !id.startsWith(".") && !id.startsWith("/") && !/^[A-Za-z]:[\\/]/.test(id),
  output: {
    file: "api/_app.mjs",
    format: "esm",
  },
});
