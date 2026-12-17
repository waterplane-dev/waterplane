/**
 * General-purpose workspaces on the launcher: the topic ask on a new session and "New workspace".
 * README.md says what this owns.
 */
import { createElement } from "react";
import type { FeatureManifest } from "../../sdk";
import { NewWorkspaceSheet } from "./NewWorkspaceSheet";
import { PromoteSheet } from "./PromoteSheet";
import { TopicSheet } from "./TopicSheet";
import { leavePromote, leaveTopicAsk } from "./actions";

export { askTopic, openNewWorkspace } from "./actions";

export const manifest: FeatureManifest = {
  id: "workspaces",
  sheets: [
    // Never restored from the URL: the topic ask holds a callback into a launch that is not in flight after a reload.
    // Only a close forgets the question: "Make it a repo" opens over this sheet and Back must land on it, not on a blank Home.
    { id: "topic", persisted: false, render: () => createElement(TopicSheet), onLeave: (r) => { if (r === "close") leaveTopicAsk(); } },
    { id: "promote", persisted: false, render: () => createElement(PromoteSheet), onLeave: leavePromote },
    { id: "newworkspace", persisted: false, render: () => createElement(NewWorkspaceSheet) },
  ],
};
