/* Editable content for the two lists. Everything else is plain text in the HTML files. */

// PLACEHOLDERS. The program does not publish individual student projects yet,
// so these five titles and descriptions are invented samples.
// Replace them, and set `image` to a file in /public to swap the pixel illustration for a real picture.
// scene: hedge | knit | sleeve | chair | river
// featured: true shows the project in the large size. A row has four columns: large takes two, small takes one.
// Images are shown square.
export const projects = [
  { title: 'River Minutes', text: 'The Pegnitz, transcribed as the minutes of a very long meeting', by: 'Student name', year: '2026', href: '#', scene: 'river' },
  { title: 'Soft Weights', text: 'A knitted neural network you can unpick by hand', by: 'Student name', year: '2026', href: '#', scene: 'knit', featured: true },
  { title: 'Superposed', text: 'A chair drawn in every state it could have had', by: 'Student name', year: '2026', href: '#', scene: 'chair' },
  { title: 'Second Sleeve', text: 'A garment that repeats the last gesture someone made to you', by: 'Student name', year: '2025', href: '#', scene: 'sleeve', featured: true },
  { title: 'Hedge Vote', text: 'A planning tool that gives a hedge a say in its street', by: 'Student name', year: '2025', href: '#', scene: 'hedge' },
];

// Real entries, with sources.
export const publications = [
  { year: '2025', title: 'proto', text: 'Exhibition, talks and round tables by the master’s students at Space Between, Nuremberg', href: 'https://d.th-nuernberg.de/blog/2025/06/proto-the-master-days-design-for-digital-futures/' },
  { year: '2022', title: 'Integrating Wearable Technologies in the Performing Arts: A Holistic Approach to Interactive Costuming', text: 'Michaela Honauer. Dissertation, University of Southern Denmark', href: 'https://portal.findresearcher.sdu.dk/en/publications/integrating-wearable-technologies-in-the-performing-arts-a-holist' },
  { year: '2020', title: 'Overcoming Reserve: Supporting Professional Appropriation of Interactive Costumes', text: 'Michaela Honauer, Danielle Wilde, Eva Hornecker. ACM DIS', href: 'https://doi.org/10.1145/3357236.3395498' },
  { year: '2018', title: 'Creating and Staging Interactive Costumes', text: 'Michaela Honauer. ACM TEI', href: 'https://doi.org/10.1145/3173225.3173343' },
  { year: '2017', title: 'Designing (Inter)Active Costumes for Professional Stages', text: 'Michaela Honauer. In Smart Textiles, Springer', href: 'https://doi.org/10.1007/978-3-319-50124-6_13' },
];
