# Listening Map test setup

Use [Nexus course 28397](https://nexus.union.edu/course/view.php?id=28397) and the Worker `listening-map-test`. Deployed, registered and checked in Nexus on 2026-12-18 (sections 1 to 3). Section 4, direct access to `/admin`, is not set up. Leave the existing Theory Lab registration in place.

## 1. Deploy the test Worker

1. Make a new read-only deploy key on `course-tool-lti` for this repository. Theory Lab's private key was deleted from the Mac and GitHub won't show a saved secret again, so it can't be reused. Leave Theory Lab's key in place, since its deploys still use it.
   1. In Terminal, make the key pair. It has no passphrase because GitHub Actions can't type one.

      ```bash
      ssh-keygen -t ed25519 -N "" -C "listening-map-deploys" -f ~/.ssh/listening-map-deploys
      ```

   2. Copy the public half.

      ```bash
      pbcopy < ~/.ssh/listening-map-deploys.pub
      ```

   3. Open [course-tool-lti → Settings → Deploy keys](https://github.com/cechandler/course-tool-lti/settings/keys) and choose **Add deploy key**. Title it `listening-map-deploys`, paste the public half, leave **Allow write access** unchecked and save.
   4. Copy the private half.

      ```bash
      pbcopy < ~/.ssh/listening-map-deploys
      ```

   5. Open [listening-map → Settings → Secrets and variables → Actions](https://github.com/cechandler/listening-map/settings/secrets/actions). Add a repository secret named `COURSE_TOOL_LTI_KEY` and paste the whole private half, including its BEGIN and END lines.
   6. After the first deploy works, delete both local key files. If the key is needed again, make a new one and remove the old one from `course-tool-lti`.

      ```bash
      rm ~/.ssh/listening-map-deploys ~/.ssh/listening-map-deploys.pub
      ```

2. On the same Actions secrets page add `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. The token needs Workers Scripts edit and D1 edit for this account. It may need to be a new one too, because Cloudflare shows a token only once and GitHub won't show Theory Lab's. Make a separate token for Listening Map in the Cloudflare dashboard. Don't roll Theory Lab's token, since that would break its deploys.
3. When ready to deploy, use **Deploy Listening Map test** on `main`. A push to `main` also runs it. It tests the tool, finds or creates D1 database `listening-map-test`, fills in its ID in the runner's checkout, applies migrations and deploys the Worker. Keep the placeholders in git.
4. Open [the test gateway](https://listening-map-test.union-music.workers.dev/) and [the public keyset](https://listening-map-test.union-music.workers.dev/lti/jwks). Check that the keyset contains a key. The first visit creates this copy's signing key. An empty list of accepted platforms is expected initially.

Never set `DEV_LOGIN` or `DEV_PLATFORMS` on a deployed Worker.

## 2. Register a separate external tool

In the sandbox course open **More → LTI External tools → Add tool**. Choose manual configuration and enter these values.

| Nexus field | Value |
|---|---|
| Tool name | Listening Map (test) |
| Tool URL | `https://listening-map-test.union-music.workers.dev/lti/launch` |
| LTI version | LTI 1.3 |
| Public key type | Keyset URL |
| Public keyset | `https://listening-map-test.union-music.workers.dev/lti/jwks` |
| Initiate login URL | `https://listening-map-test.union-music.workers.dev/lti/login` |
| Redirection URIs, one per line | `https://listening-map-test.union-music.workers.dev/lti/launch`<br>`https://listening-map-test.union-music.workers.dev/lti/deeplink` |
| Supports Deep Linking | Checked |
| Content Selection URL | `https://listening-map-test.union-music.workers.dev/lti/launch` |
| Default launch container | New window |
| Assignment and Grade Services | Grade sync and column management |
| Names and Role Provisioning Services | Retrieve members' information |
| Privacy | Always share the launcher's name, never share email, always accept grades |

Save, then choose **View configuration details** from the tool menu. Copy the client ID and deployment ID as strings. Verify the platform ID and service URLs against those Nexus gives you. Replace the empty `registered` list in [src/platforms.ts](../src/platforms.ts) with this entry using the two actual IDs.

```ts
export const registered: Platform[] = [{
  label: "Union Nexus (Listening Map test, course 28397)",
  issuer: "https://nexus.union.edu",
  clientId: "CLIENT_ID_FROM_NEXUS",
  deploymentIds: ["DEPLOYMENT_ID_FROM_NEXUS"],
  authUrl: "https://nexus.union.edu/mod/lti/auth.php",
  tokenUrl: "https://nexus.union.edu/mod/lti/token.php",
  jwksUrl: "https://nexus.union.edu/mod/lti/certs.php",
}];
```

Deploy the updated test copy and verify the gateway lists the new registration. The dashboard's `NEXUS_CLIENT_ID` and `NEXUS_DEPLOYMENT_ID` are for the separate production registration.

## 3. Check both activities

1. Add an **External tool** activity. Choose **Listening Map (test) → Select content → Listening maps**. Leave it ungraded. Save and launch as instructor. The start screen opens. Click **Instructor console**, then confirm the console opens and Students shows the Nexus roster.
2. Add a second activity with **Listening assignment**. Set gradebook points, save, then launch it as instructor. Set the corresponding point total, instructions and sharing. For complete/incomplete use a one-point column. If the picker was skipped, choose the activity type on first instructor launch.
3. Use an enrolled test student to open the assignment, make a map, add a label and hand it in. In the instructor console open **Grading queue**, pin a comment and send a grade. Check the student sees it and the correct Nexus column has the score. **Assignments** shows waiting grades and a Retry button. If it says **No grade column**, check grade services and launch the graded Nexus activity again.
4. If names are missing, check name sharing and membership services, then relaunch. Names are looked up on demand. The console uses the gradebook list to show unopened assignments in a course copy when Nexus supplies their resource links and Listening Map identifiers.

## 4. Enable direct instructor access to /admin

The Worker returns 404 for both admin routes while any required variable is missing. Set up the path policy first. A whole-Worker Access challenge would block Nexus launches, key retrieval and grade services.

1. In Cloudflare **Zero Trust → Access controls → Applications**, create a [self-hosted application](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/) called **Listening Map test admin**. Use the existing team and note its domain, such as `your-team.cloudflareaccess.com`.
2. Add the public hostname `listening-map-test.union-music.workers.dev` with path `admin`. Check that the [path rule](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/app-paths/) covers both `/admin` and `/admin/open`. Leave the rest of the hostname public. If the dashboard will not accept this workers.dev hostname for a path rule, leave direct sign-in disabled until a custom hostname is available.
3. Add an **Allow** policy with **Include → Emails** and only the approved Union instructor addresses. Use Google or One-time PIN for sign-in. Anyone allowed by both this policy and the Worker can open every course in the test database as instructor.
4. Save the application. Copy its **Application Audience (AUD) Tag**. Under **Workers & Pages → listening-map-test → Settings → Variables and Secrets**, add three plain-text variables and deploy the change.

| Variable | Value |
|---|---|
| `ACCESS_TEAM_DOMAIN` | Team domain from step 1 |
| `ACCESS_AUD` | This application's AUD tag |
| `ADMIN_EMAILS` | Same approved email addresses, comma-separated |

5. In a private window visit [the admin page](https://listening-map-test.union-music.workers.dev/admin). Verify the sign-in challenge, then choose **Open as instructor**. Confirm the console opens. Check the public keyset in a signed-out window and launch from Nexus again. A 403 after login means the Worker rejected the Access assertion or email. Compare the team domain, AUD and email list. Remove any one variable to disable new direct sign-ins. Existing tool sessions last up to 12 hours.
