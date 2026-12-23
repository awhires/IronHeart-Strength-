# Iron Heart Strength private iPhone beta

## Before sending invitations

- After release approval, use one HTTPS origin for the website and API. Serve the production web build with the existing Node production server behind a trusted TLS proxy. Redirect HTTP at the edge, restrict direct access to the backend and preserve Host and X-Forwarded-Proto. Verify a trusted certificate on the target iPhone.
- Use a persistent SQLite volume with a verified backup. Existing users, sessions and records stay in place. The server creates beta_members and beta_invites on startup. Never enable demo mode. Leave VITE_API_URL and VITE_API_BASE_URL empty for the website and VITE_STANDALONE_DEMO false. Keep the Android build configuration separate.
- Enable PRIVATE_IPHONE_BETA=true on the server only after approval. Disabling it closes new registrations and invitations. Existing accounts retain access and privacy protections. Use the existing head coach account.
- The website requires connectivity. No service worker caches private API responses. Sessions expire after seven days. Use a personal, locked device and sign out when finished. Check for pending workout saves before signing out.

## Invite five testers

1. Track B01 through B05 privately. Record invitation date, iOS version, device, signup confirmed, assignment verified, workout saved, history verified and feedback received.
2. In Coach mode open Athletes → Invite beta athlete. Enter the tester's email. Send the single-use code privately to that exact address with the website link. Iron Heart does not send mail. Do not put the code in the URL or in a shared group chat.
3. Each reservation lasts seven days. Reissuing for the same address invalidates the previous code. Pending invitations and joined testers share five places. A tester who already has an account should contact the coach instead of registering again.
4. After signup, search Athletes by username or email and assign a short test workout only to that athlete. Membership does not assign a program.
5. For password recovery, verify identity through the registered email, then use Invite / reset on the matching athlete. Send the reset code only to that email. Use Join with invite / reset password on the login screen. Redemption invalidates previous sessions. Never request a password.

## Message for each tester

Open the private link in iPhone Safari. Tap Sign Up and enter your code, invited email, a unique username and a unique password of at least 12 characters. Use Share → Add to Home Screen, enable Open as Web App if shown and tap Add. Launch Iron Heart from its icon. Sign in again if prompted. Use your email or username.

Confirm your own profile appears. Once your coach assigns a workout, open Training, enter actual results and save once. Close and reopen the app, check Workout history, then ask Iron Heart about the exercise you completed. Test both Safari and the Home Screen icon. Report any unexpected sign-out or missing workout. If another person's records appear, stop immediately and privately alert the coach.

## Feedback

Send feedback privately to the coach after the first workout and again after a week. Include tester ID, iPhone and iOS version, Safari or Home Screen, date and time, steps, expected result, actual result and whether the issue blocks training. Redact screenshots. Never include passwords, invitation codes, account details, health information or other athletes' information. Pause onboarding for privacy incidents, account access failures or lost workout data.
