import { cache } from "react";
import { getTaskRepository } from "@/lib/tasks";

/** The tasks of the page being rendered: read once, even though several blocks of the home screen need them (US-19.1). */
export const loadTasks = cache(() => getTaskRepository().list());
