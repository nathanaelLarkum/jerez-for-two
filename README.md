# Jerez for two

A day out as a game. Two people share one walk around Jerez de la Frontera, and each secretly leads half of it.

- Pick your name. You see your own stops and route; the other person's are mystery stops.
- List 4 facts and one fake, and add a quiz question to each stop you lead.
- Tap "We're here!" on arrival to reveal a stop and unlock its quiz questions.
- Colour hunt: photograph 9 things in your secret colour and guess the other person's. Swap codes at the end to reveal both.
- Scavenger hunt: tick off what you spot. The carved date goes to whoever finds the oldest.
- Quiz: your facts become a fill-in-the-gap quiz on the other person's phone, where they also have to spot your fake.
- Score: swap codes on the way home to add up hunt, colour guess and quiz points.
- Works offline and can be added to a phone's home screen.

Plain HTML, CSS and JavaScript, with no build step. Run `npx netlify dev` to try it with sharing, or `python3 -m http.server` without.
To make it about another trip, edit `data.js` and replace the images.

Notes and progress are saved on the phone and shared through one Netlify function, so they follow your name to any phone. There is no sign-in: anyone with the link can change them. Secrets are hidden in the app, not encrypted: anyone reading `data.js` can see them.

Map: Instituto Geográfico Nacional de España, CC BY 4.0. Route: FOSSGIS / OSRM, © OpenStreetMap contributors.
Photos: Wikimedia Commons, credited in the app under Stops. Map library: Leaflet (BSD-2-Clause).
