import { readFileSync } from "node:fs";
import YAML from "yaml";
import swaggerUi from "swagger-ui-express";

export const openapi = YAML.parse(readFileSync(new URL("./openapi.yaml", import.meta.url), "utf8"));
export { swaggerUi };
