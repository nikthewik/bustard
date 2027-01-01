# Changelog

Versions follow [Semantic Versioning](https://semver.org/): the first number changes when something people rely on breaks or the app changes radically, the second for new features, the third for fixes. Timetable updates are not versions: they arrive every day on their own.

## 1.2.0

- **Search** suggests several stops near you, with their distance and where their buses go, so you can tell the two sides of a road apart. Suggestions are grouped into nearby stops, favorites and all the others.
- Once you've chosen where you leave from, Search only suggests stops you can reach without changing bus, on the date and from the time you set. Date and time now come first.
- On iPhone, the suggestions stay above the keyboard.
- **Map** shows where you are, with a button to center on you.
- Tap a stop on the map to see all the directions of its buses, or that it only has arrivals.
- **Home** remembers that you share your position, so the next buses are ready as soon as you open the app. While it looks for them, a placeholder keeps the page from jumping.
- The last rows of a page no longer end up hidden behind the tab bar on iPhone.

## 1.1.0

- **Home** tells you at a glance where each bus is headed: the title is the direction of the card in front.
- With your position on, Home also shows your favorites when they are in the area: first the best bus near you, then your saved journeys and stops. Saved journeys count without a position too, and their cards show where to get off.
- Home cards leave within an hour (saved journeys within three), and later departures of the same journey come last.
- **Trips** show how long your own journey takes, and group the stops before you get on and after you get off. Tap to see them all.
- Icons next to the trip details and the stop page options.
- In the installed iPhone app, the header no longer scrolls away and the map controls stay above the tab bar.
- Saved journeys are now called "Corse" in the app, like everywhere else.

## 1.0.1

- Swiping the cards on Home works reliably on iPhone: the page no longer scrolls and cancels the swipe when your finger drifts up or down.
- Going back, the previous card slides over the stack instead of leaving a gap.

## 1.0.0

The first tagged version of Bustard: Cotral timetables for the whole of Lazio, offline.

- **Home** shows the next buses around you as cards to swipe, weighing the wait against the walk.
- **Map** with every stop, a popup with the next departures, and favorites always in view.
- **Search** between two stops, with only the destinations you can reach without changing bus, and recent searches.
- **Stops** on the two sides of a road are shown together, so you can tell which one to wait at.
- **Trips** have a timeline from where you get on to where you get off, and a sign when they take the motorway.
- **Favorites** with your own names, which you can export and import as a file.
- New Liquid Glass look and icon, with light and dark themes.
- Going back returns to the page as you left it.
