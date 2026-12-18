import { definePlatforms, type Platform } from "course-tool-lti/platforms";
import { tokenFor } from "course-tool-lti/token";

// The test copy's Nexus registration (docs/NEXUS-SETUP.md, section 2). None of these values are secret.
export const registered: Platform[] = [{
  label: "Union Nexus (Listening Map test, course 28397)",
  issuer: "https://nexus.union.edu",
  clientId: "ZW8i0bW8ptSHlZ6",
  deploymentIds: ["179"],
  authUrl: "https://nexus.union.edu/mod/lti/auth.php",
  tokenUrl: "https://nexus.union.edu/mod/lti/token.php",
  jwksUrl: "https://nexus.union.edu/mod/lti/certs.php",
}];
export const platforms = definePlatforms({ name: "Listening Map", registered });
export const accessToken = tokenFor(platforms.findPlatform);
