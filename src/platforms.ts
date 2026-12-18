import { definePlatforms, type Platform } from "course-tool-lti/platforms";
import { tokenFor } from "course-tool-lti/token";

// Add the sandbox registration here after Nexus assigns its IDs.
export const registered: Platform[] = [];
export const platforms = definePlatforms({ name: "Listening Map", registered });
export const accessToken = tokenFor(platforms.findPlatform);
