// Connects the plugin to Modelith. Only passes messages; the decisions live in check.ts and trace-csv.ts.
// Message reference: https://github.com/modelith/modelith/blob/dev/docs/reference/script-plugins.md

import { connectToHost, type ModelSnapshot } from "modelith-plugin-sdk";
import { duplicateNames } from "./check.ts";
import { traceCsv, utf8Base64WithBom } from "./trace-csv.ts";

const host = connectToHost(self);
let model: ModelSnapshot = { elements: [], relations: [] };

host.onMessage((message) => {
  switch (message.type) {
    case "activate":
      host.send({ type: "ready" });
      break;
    case "didChange":
      // `model` comes only with the "model:read" permission.
      model = message.model ?? { elements: [], relations: [] };
      host.send({ type: "diagnostics", version: message.version, items: duplicateNames(model) });
      break;
    case "export":
      if (message.exporter === "trace-csv") {
        host.send({ type: "exported", requestId: message.requestId, fileName: "trace.csv", mediaType: "text/csv", base64: utf8Base64WithBom(traceCsv(model)) });
      } else {
        host.send({ type: "failed", requestId: message.requestId, message: `Unknown exporter "${message.exporter}"` });
      }
      break;
    default:
      break;
  }
});
