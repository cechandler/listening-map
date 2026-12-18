import { Hono } from "hono";
import { mountGateway } from "course-tool-lti/gateway";
import { platforms, accessToken } from "./platforms";
import { launch } from "./app/launch";
import { pickerItems, pickerPage } from "./app/picker";
import { mountAdmin } from "./app/admin";
import { mountApi } from "./app/api";
import { mountPages } from "./app/pages";

const app = new Hono<{Bindings:{DB:D1Database}}>();
mountGateway(app,{name:"Listening Map", tag:"listening-map", stateCookie:"lm_state",
  workers:{production:"listening-map"}, platforms,accessToken,pickerItems,pickerPage,launch});
mountAdmin(app);
mountApi(app);
mountPages(app);
export default app;
