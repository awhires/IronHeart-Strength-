# Iron Heart Strength private iPhone beta

## Before sending invitations

- After release approval, use one HTTPS origin for the website and API. Serve the production web build with the existing Node production server behind a trusted TLS proxy. Redirect HTTP at the edge, restrict direct access to the backend and preserve Host and X-Forwarded-Proto. Verify a trusted certificate on the target iPhone.
- Use a persistent SQLite volume with a verified backup. Existing users, sessions and records stay in place. The server creates beta_members, beta_invites and beta_links on startup. Verify DB_PATH is on the persistent disk (expected /var/data/iron-heart.sqlite), and that a single service instance handles both creation and signup. Keep request-body logging disabled. Never enable demo mode. Leave VITE_API_URL and VITE_API_BASE_URL empty for the website and VITE_STANDALONE_DEMO false. Keep the Android build configuration separate.
- Enable PRIVATE_IPHONE_BETA=true on the server only after approval. Disabling it closes new registrations and invitations. Existing accounts retain access and privacy protections. Use the existing head coach account. PRIVATE_BETA_LIMIT is optional and defaults to 5. Pending links, older pending codes and registered beta members share the limit. Expired or revoked reservations free a place.
- The website requires connectivity. No service worker caches private API responses. Sessions expire after seven days. Use a personal, locked device and sign out when finished. Check for pending workout saves before signing out.

## Invite five testers

1. Track B01 through B05 privately. Record invitation date, iOS version, device, signup confirmed, assignment verified, workout saved, history verified and feedback received.
2. In Coach mode open Athletes, enter the athlete’s email, and tap Generate Invite Link → Copy Link. Send the full link directly by text or email. Never use a URL shortener or share it in a group chat. Iron Heart does not send mail. The original secret is available to copy only when generated.
3. Review Invitation history for Pending, Used, Expired or Revoked status. Revoke unused links there. Each reservation lasts seven days. Reissuing for the same email replaces the prior invitation. A tester who already has an account should contact the coach instead of registering again. Previously issued codes still work through Sign Up with an older code until expired, replaced or used.
4. After signup, search Athletes by username or email and assign a short test workout only to that athlete. Membership does not assign a program.
5. For password recovery, verify identity through the registered email, then use Invite / reset on the matching athlete. Send the reset code only to that email. Use Existing account / reset password on the login screen. Redemption invalidates previous sessions. Never request a password.

## Message for each tester

Open the private link in iPhone Safari. You should see Join Iron Heart without a code field. Enter your invited email, a unique username and a unique password of at least 12 characters. After signup, use Share → Add to Home Screen, enable Open as Web App if shown and tap Add. Launch Iron Heart from its icon. Sign in again if prompted. Use your email or username.

Confirm your own profile appears. Once your coach assigns a workout, open Training, enter actual results and save once. Close and reopen the app, check Workout history, then ask Iron Heart about the exercise you completed. Test both Safari and the Home Screen icon. Report any unexpected sign-out or missing workout. If another person's records appear, stop immediately and privately alert the coach.

## Feedback

Send feedback privately to the coach after the first workout and again after a week. Include tester ID, iPhone and iOS version, Safari or Home Screen, date and time, steps, expected result, actual result and whether the issue blocks training. Redact screenshots. Never include passwords, invitation links or codes, account details, health information or other athletes' information. Pause onboarding for privacy incidents, account access failures or lost workout data.
