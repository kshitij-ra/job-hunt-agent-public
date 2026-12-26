// Campus-style resume template: the look of a typical Indian
// campus-placement resume (serif text, grey shaded section bars, bold role
// lines with italic dates) rebuilt to stay ATS-safe.
//
// Kept ATS-safe on purpose: single column, no tables (an education table can
// extract out of order), no letter-spaced name, real text only. Font: Crimson
// Text (SIL OFL). Content arrives as JSON in sys.inputs.data, inserted
// as plain strings.

#let d = json(bytes(sys.inputs.data))

#set document(title: d.name + " - Resume", author: d.name)
#set page(paper: "a4", margin: (x: 1.5cm, top: 1.1cm, bottom: 1.1cm))
#set text(font: "Crimson Text", size: 11pt, lang: "en", hyphenate: false)
#set par(leading: 0.42em, spacing: 0.55em, justify: true)
#set list(indent: 0.6em, body-indent: 0.5em, spacing: 0.38em, marker: [•])

#let shade = luma(217)

// Section bar: grey fill with a thin border, bold capitals. No letter-spacing
// (spaced letters extract as "S U M M A R Y" in many ATS parsers).
#let section(title) = block(
  width: 100%, above: 0.8em, below: 0.45em,
  fill: shade, stroke: 0.6pt, inset: (x: 4pt, y: 2.5pt),
)[#text(size: 10.5pt, weight: "bold", upper(title))]

// Bold left text with italic bold dates flush right.
#let role-line(left, right) = block(below: 0.3em, breakable: false)[
  #left #h(1fr) #text(weight: "bold", style: "italic", right)
]

// Header
#align(center)[
  #text(size: 19pt, weight: "bold", upper(d.name)) \
  #if d.headline != "" { text(size: 11.5pt, d.headline) } \
  #text(size: 9.5pt, d.contact_line)
]

#if d.summary != "" {
  section("Professional Summary")
  d.summary
}

#if d.experience.len() > 0 {
  section("Work Experience")
  for job in d.experience {
    role-line([#text(weight: "bold", job.title + ", " + job.employer)#if job.location != "" [, #job.location]], job.dates)
    if job.bullets.len() > 0 { list(..job.bullets.map(b => [#b])) }
    v(0.1em)
  }
}

#if d.projects.len() > 0 {
  section("Projects")
  for p in d.projects {
    block(below: 0.3em, breakable: false)[
      #text(weight: "bold", p.name) #if p.link != "" { text(size: 9.5pt, " | " + p.link) }
    ]
    list(..p.bullets.map(b => [#b]))
  }
}

#if d.education.len() > 0 {
  section("Education")
  for e in d.education {
    role-line(text(weight: "bold", e.line), e.dates)
    if e.detail != "" { block(above: 0em, below: 0.4em, e.detail) }
  }
}

#if d.certifications.len() > 0 {
  section("Certifications")
  list(..d.certifications.map(c => [#c]))
}

#if d.skills.len() > 0 {
  section("Skills")
  list(..d.skills.map(s => [#text(weight: "bold", s.category + ":") #s.items]))
}
