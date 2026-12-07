# MoveWell Maestro E2E

The flows use Expo Go (`host.exp.exponent`) and Metro at `exp://10.0.2.2:8082`. Start Metro on port 8082 and connect the Android Emulator before running them.

## Existing unauthenticated flows

Run the four onboarding/login flows from the repository root:

```powershell
npm.cmd --prefix frontend run test:e2e
```

These flows intentionally use `clearState: true` to start at onboarding. They clear Expo Go's app state, including its stored Supabase session.

## Authenticated read-only flows

Sign in to the existing test account manually in Expo Go before running this suite. Keep the session in app storage; the authenticated flows use `clearState: false` and never submit credentials. Run them separately from the onboarding suite:

```powershell
npm.cmd --prefix frontend run test:e2e:authenticated
```

The authenticated flows live in `authenticated/` and are independent: each opens the Metro URL and starts from the persisted authenticated session.

- `dashboard-readonly.yaml`: checks Home and the Active Challenges section.
- `bottom-navigation-readonly.yaml`: visits Challenges, My Challenges, Profile, and Home.
- `browse-challenge-details-readonly.yaml`: opens the first available challenge and checks its Rules, Details, and Rewards sections. It does not press Join/Withdraw, Save, or progress controls.
- `profile-readonly.yaml`: checks Profile Information without editing it.
- `goals-readonly.yaml`: opens My Goals without creating or changing goals.
- `record-workout-readonly.yaml`: checks the workout form and Save Workout control without submitting it.
- `workout-history-readonly.yaml`: checks Saved Workouts. The account must already have at least one workout; the flow does not create one.

These flows only navigate and read current app data. They do not submit forms or modify Supabase rows. The emulator was last observed on the Login screen, so sign in manually before attempting them. Do not include credentials in YAML or source control.

## Deferred write journeys

Join/Withdraw, Workout create/update/delete, and Goal create/update/progress/delete are not included. They mutate the signed-in user's data. Workout saves can also sync a Google Calendar event when that integration is connected; deleting a workout attempts to remove that event. Goal deletion can also remove an existing reminder. These operations need a concrete record-impact review and approval before any flow is added or run.

Read-only screens require the existing project's schema and policies. Browse/details also need at least one readable active/upcoming challenge; workout history needs at least one existing workout. This checkout has no SQL migration files, so deployed schema and RLS behavior cannot be verified here.
