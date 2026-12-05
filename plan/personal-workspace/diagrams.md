# Personal workspace in four diagrams

Proposed for staging. The implementation plan describes the [owner’s experience](README.md#where-things-live), [architecture](README.md#from-any-module-to-one-workspace) and [acceptance checks](README.md#build-order-and-staging-acceptance).

Open the rendered [flow](flow.png), [sitemap](sitemap.png), [wireframe](wireframe.png) or [ERD](erd.png) at full size.

## 1. Flow · from a change to a visible action

```mermaid
sequenceDiagram
    participant C as Virtual computer
    participant H as Opal & helpers
    participant D as Local daemon
    participant V as Personal views & bell
    alt Authorized outside update
        C->>D: Deliver receipt, source ID and revision
        D->>D: Validate scope, ordering and identity
        D-->>C: Acknowledge durable intake
    else Local module change
        H->>D: Commit source record through normal ops
    end
    opt New or changed source structure
        D->>H: Assign one mapping step
        H-->>D: Return mapping and supporting evidence
        D->>D: Validate or keep unresolved
    end
    D->>D: Update affected entries and counts
    D-->>V: Refresh relevant views
    opt Fresh activity underway today
        D-->>V: Update one Live card in place
        D-->>V: Retire on stale, terminal or day-end state
    end
    V->>D: Owner acts on the original item
    D-->>V: Commit change and refresh linked views
```

Closing a task updates its original record. The next committed change refreshes every place that shows that task. A card expiring changes presentation only.

## 2. Sitemap · where each thing appears

```mermaid
flowchart LR
    yours["Yours"] --> home["Home · studio"]
    yours --> mission["Mission Control"]
    mission --> module["Module overviews and workflows"]
    yours --> personal["Conditional rail entries"]
    yours --> cal["Calendar · Agenda, Day, 3 days, Week and Month"]
    yours --> browse["All views"]
    personal --> tasks["My Tasks"]
    personal --> inbox["Inbox"]
    personal --> waiting["Waiting"]
    personal --> passes["Passes"]
    personal --> lists["Lists"]
    yours --> curios["Curios · followed people, topics and products"]
    yours --> folders["Folders"]
    folders --> mine["Owner’s folders and subfolders"]
    folders --> loose["Unfiled"]
    folders --> lookup["By module"]
    mine --> mix["Page · view · record · file · artifact"]
    yours --> pin["Pins · direct links"]
    shell["Global controls"] --> bell["Bell · approvals, nudges and Live"]
    shell --> search["Search · jump to an original"]
```

“Conditional rail entries” is a diagram grouping. The owner sees individual destinations beside Mission Control. A routine can supply Calendar or My Tasks. Live occupies the bell across all destinations.

## 3. Wireframe · a Saturday with a repair and a trip

```mermaid
block-beta
    columns 6
    brand["Yours"] title["Calendar"]:3 tools["Search     ·     Bell"]:2
    home["Home"] today["Today     ·     Saturday"]:3 live["Live     ·     09:42"]:2
    mc["Mission Control"] first["10:00     Bike pickup"]:3 status["Courier arrives in 8 min"]:2
    cal["▸ Calendar"] act["Show pickup pass"]:2 space detail["Track delivery    ·    Hide"]:2
    todo["My Tasks"] second["18:30     Train to Kyoto"]:3 space:2
    inbox["Inbox"] train["Show ticket"]:2 space:3
    passes["Passes"] next["Tomorrow"]:3 space:2
    lists["Lists"] nextrow["09:15     Walking tour"]:3 space:2
    folders["Folders"] space:5
    classDef heading fill:#334943,stroke:#334943,color:#ffffff
    classDef active fill:#dcebe5,stroke:#628673,color:#18392a
    classDef quiet fill:#fafbf9,stroke:#e3e7e0,color:#343e39
    classDef card fill:#f7eedb,stroke:#ddc99b,color:#51442c
    class brand,title,tools heading
    class cal,act,train active
    class home,mc,todo,inbox,passes,lists,folders,first,second,nextrow quiet
    class live,status,detail card
```

The right-hand card floats at the top right and reserves no permanent column. On a narrow window it collapses to a single status line in the bell. Waiting is absent in this example because the owner has no qualifying promise and has not pinned it. Opening the pickup pass shows the original code. Back returns to the same calendar day.

## 4. ERD · what is stored once and what is derived

```mermaid
erDiagram
    SOURCE_ITEM ||--o{ EVIDENCE : supports
    SUBJECT ||--o{ EVIDENCE : substantiated_by
    SUBJECT ||--o{ PERSONAL_ENTRY : projects
    MAPPING ||--o{ PERSONAL_ENTRY : derives
    SUBJECT ||--o{ OWNER_STATE : remembers
    SOURCE_ITEM ||--o{ PLACEMENT : filed_as
    FOLDER ||--o{ PLACEMENT : holds
    FOLDER o|--o{ FOLDER : contains
    WORK_STEP o|--o{ EVIDENCE : proposes
    WORK_STEP o|--o{ WORK_STEP : delegates
    SOURCE_ITEM {
        string ref PK
        string kind
        string native_id
        string revision
    }
    SUBJECT {
        string id PK
        string canonical_key UK
    }
    EVIDENCE {
        string subject_id FK
        string source_ref FK
        string source_revision
        string fact_role
        string locator
    }
    MAPPING {
        string id PK
        string revision
        string source_binding
    }
    PERSONAL_ENTRY {
        string subject_id FK
        string mapping_id FK
        string kind
        string role
        string occurrence_key
    }
    OWNER_STATE {
        string subject_id FK
        string facet_key
        string occurrence_key
        string decision
    }
    FOLDER {
        string id PK
        string parent_id FK
        string name
    }
    PLACEMENT {
        string folder_id FK
        string source_ref FK
        string origin
    }
    WORK_STEP {
        string id PK
        string parent_id FK
        string assignee
        string result_ref
    }
```

This is a logical ERD within one workspace. A source reference resolves through the native store. A subject identifies one real obligation, booking, pass, list, thread or activity across sources. Evidence records the role of each fact, so a message about a booking can support its pass without proving that a refund arrived. Personal entries can be rebuilt. Read state, owner corrections and folder placements are durable. The selected mapping owns the entry; other matching sources contribute evidence. The durable step ledger identifies who did the work.
