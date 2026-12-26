// Classic ATS-friendly resume template.
//
// Single column, standard headings, real text, one open font (Lato), no
// tables/images/icons. All content arrives as JSON in sys.inputs.data and is
// inserted as plain strings, so special characters in your data can never be
// interpreted as Typst markup.
//
// Edit freely: layout lives here, content in profile/ and the tailored JSON.

#let d = json(bytes(sys.inputs.data))

#set document(title: d.name + " - Resume", author: d.name)
#set page(paper: "a4", margin: (x: 1.45cm, top: 1.1cm, bottom: 1.1cm))
#set text(font: "Lato", size: 9.8pt, lang: "en", hyphenate: false)
#set par(leading: 0.48em, spacing: 0.6em)
#set list(indent: 0.2em, body-indent: 0.45em, spacing: 0.42em, marker: [•])

// Section heading: bold capitals with a rule. No letter-spacing (spaced
// letters extract as "S U M M A R Y" in many ATS parsers).
#let section(title) = block(width: 100%, above: 0.85em, below: 0.45em, stroke: (bottom: 0.6pt), inset: (bottom: 2.5pt))[
  #text(size: 10.5pt, weight: "bold", upper(title))
]

// Header
#align(center)[
  #text(size: 17pt, weight: "bold", d.name) \
  #if d.headline != "" { text(size: 10.5pt, d.headline) } \
  #text(size: 8.8pt, d.contact_line)
]

#if d.summary != "" {
  section("Professional Summary")
  d.summary
}

#if d.experience.len() > 0 {
  section("Work Experience")
  for job in d.experience {
    block(below: 0.35em, breakable: false)[
      #text(weight: "bold", job.title) — #job.employer #h(1fr) #job.dates \
      #if job.location != "" { text(size: 8.8pt, style: "italic", job.location) }
    ]
    if job.bullets.len() > 0 { list(..job.bullets.map(b => [#b])) }
    v(0.15em)
  }
}

#if d.projects.len() > 0 {
  section("Projects")
  for p in d.projects {
    block(below: 0.35em, breakable: false)[
      #text(weight: "bold", p.name) #if p.link != "" { text(size: 8.8pt, " | " + p.link) }
    ]
    list(..p.bullets.map(b => [#b]))
  }
}

#if d.education.len() > 0 {
  section("Education")
  for e in d.education [
    #text(weight: "bold", e.line) #h(1fr) #e.dates \
    #if e.detail != "" { text(size: 8.8pt, style: "italic", e.detail) } \
  ]
}

#if d.certifications.len() > 0 {
  section("Certifications")
  for c in d.certifications [
    #c \
  ]
}

#if d.skills.len() > 0 {
  section("Skills")
  for s in d.skills [
    #text(weight: "bold", s.category + ":") #s.items \
  ]
}
