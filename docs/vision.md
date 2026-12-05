# NEXT LIFE
## Foundational Project Vision & Development Principles

This document establishes the long-term vision, design philosophy, technical direction and development principles for **Next Life**.

I want you to treat this as the foundational reference for the entire project. It should guide future decisions, development tasks and architectural choices.

Read and understand the complete document before proceeding.

**Important: This document defines what Next Life is intended to become. It is not an instruction to immediately build every system, feature or mechanic described here.**

---

# 1. The Vision

Next Life is intended to become a large-scale, persistent, realistic life simulation and social experiment.

It combines four major concepts:

- Survival game
- Civilisation simulator
- Virtual life simulator
- Social experiment

The social experiment is the deeper purpose of the game.

Players enter a shared world and make their own decisions. There should be no predefined outcome for how society develops, how players organise themselves, or what individuals choose to do with their lives.

One player might become a farmer. Another might become a builder, trader, explorer, craftsman or community leader. Others might choose to live independently.

The game should provide the systems, environment and freedom for these possibilities to emerge naturally.

**The goal is not to tell players how to live. It is to create a world in which they decide for themselves.**

I want this to be an ambitious project that can evolve over many years. It could eventually become something genuinely substantial.

We need to make decisions today that support that ambition without trying to build the entire vision today.

# 2. Core Design Decisions

The following decisions establish the current direction of the game.

## World and population

- One shared, persistent world.
- Designed with the ambition of supporting thousands of simultaneous players.
- All players contribute to the same world and its shared history.
- No separate disconnected worlds as the fundamental gameplay model.
- The initial playable world will be approximately 100 × 100 metres.
- World boundaries should be capable of expanding gradually over time.
- The world should retain meaningful changes made by players.

The initial world is deliberately small. Its purpose is to establish the foundations and develop the simulation properly before expanding.

Do not interpret the long-term population target as a requirement to immediately implement infrastructure for thousands of players.

## Time and persistence

The game operates on a strict 1:1 real-world time scale.

- One real minute equals one game minute.
- One game day lasts 24 real-world hours.
- Seasons and years progress in real time.
- Player needs and environmental processes continue to evolve over time.

The world never simply stops because an individual player logs out.

However, simulation must be efficient. Inactive areas should use appropriate background simulation rather than continuously processing every detail.

The objective is to maintain a believable persistent world without wasting computing resources.

Players should not experience noticeable inconsistencies simply because an area was inactive.

## Death and characters

Character death is permanent.

When a character dies, that character's life ends. The player must create an entirely new character and begin again.

There is no conventional respawn system.

The world itself continues to exist. Its history is not reset when an individual character dies.

Death should be meaningful because the character's life is meaningful.

Do not invent additional inheritance, family continuity or character succession mechanics without discussing them first.

## Player interaction and society

Players should be able to interact naturally.

The world should allow:

- Cooperation
- Competition
- Trading
- Negotiation
- Stealing
- Forming communities
- Establishing businesses
- Creating social structures
- Making agreements
- Developing relationships

The aim is to allow genuine social behaviour and emergent civilisation.

Player-versus-player killing is not part of the current design direction.

Freedom is important, but it should not mean allowing unrestricted behaviour that makes the game unplayable for everyone else.

The exact systems for managing conflict, property disputes and destructive behaviour can be developed when they become relevant.

## Land and property

Ownership should emerge through social structures rather than relying entirely on arbitrary game mechanics.

The intended direction includes:

- Communities
- Agreements
- Boundaries
- Established property systems
- Socially recognised ownership

The aim is for ownership to feel like something that develops naturally within a society.

Do not prematurely define a complete legal or economic system.

## Gameplay and activities

The game should eventually support a broad range of lifestyles.

These include:

- Survival and managing personal needs
- Building and construction
- Occupations and businesses
- Agriculture and farming
- Animal care and husbandry
- Social life and communities
- Exploration and discovery

Players should have the freedom to pursue different paths.

These are long-term gameplay pillars, not a list of features to implement immediately.

# 3. Realism and Simulation

Next Life should aim for an advanced and detailed simulation.

Realism is a defining part of the game's identity.

Over time, the simulation should account for things such as:

- Human physiology and personal needs
- Hunger, thirst, health and energy
- Material properties
- Tool condition and degradation
- Construction processes
- Ecosystems
- Wildlife behaviour
- Weather
- Seasons
- Environmental changes
- The effects of player activity on the world

The environment should behave in ways that feel believable and consistent.

For example, materials should have meaningful properties, construction should involve appropriate processes, and natural environments should respond to changing conditions.

However, realism should remain approachable.

**The intended balance is realistic but approachable.**

Use real-world principles and believable consequences, but ensure controls, interfaces and gameplay remain intuitive.

Do not introduce unnecessary complexity purely for the sake of realism.

Where a simplified mechanic produces a better gameplay experience without undermining the simulation, simplification is acceptable.

# 4. World Simulation and Performance

The world should continue to evolve independently of individual players.

Nature, wildlife, weather, buildings and other systems should progress over time.

However, the simulation must be designed efficiently.

Not every object or entity needs to be continuously updated at full detail.

Use appropriate approaches for:

- Active areas
- Inactive areas
- Background simulation
- Time-based state changes
- Persistent world data
- Efficient updates
- Loading and unloading world areas

The player should experience a consistent world regardless of whether an area has been actively observed.

Performance and scalability are fundamental considerations.

The ambition is a large shared world with thousands of players, but the implementation should grow in stages as actual requirements emerge.

# 5. Camera and Interaction

The intended camera system supports switching between:

- First-person perspective
- Third-person perspective

The game should be designed with both PC and mobile compatibility in mind.

PC controls should be intuitive, using familiar keyboard and mouse conventions.

Mobile controls should be considered from the beginning rather than treated as an afterthought.

The exact control schemes can be established as gameplay systems are developed.

Interaction with the world should feel natural and intuitive.

# 6. Visual Identity

Next Life should have a distinctive, premium visual identity.

## Environment

The intended direction is photorealistic environments.

Avoid generic cartoon-style, low-poly or overly stylised survival game visuals.

The world should feel like a believable place.

Visual characteristics should include:

- Natural, muted greens
- Earthy browns
- Realistic vegetation
- Believable terrain
- Natural atmospheric skies
- Realistic lighting and shadows
- Convincing materials and surface detail
- Consistent environmental scale

The world should be immersive rather than visually cluttered.

## Interface

The interface should be minimal, refined and easy to understand.

It should support the simulation without distracting from the world.

## Branding

The current logo direction is:

- Uppercase NEXT LIFE
- Generous letter spacing
- Thin, elegant, modern letterforms
- Near-black background
- Subtle colour fringing
- Understated and premium presentation

The branding should feel timeless, serious and ambitious.

A separate readable interface font, such as Inter, should be used for interface elements where appropriate.

Do not replace the established minimalist typography direction with an unrelated visual identity.

# 7. Development Philosophy

This is one of the most important sections of the document.

I want to build Next Life properly from the beginning.

However, I do not want development to become unnecessarily complicated, slow or expensive.

The guiding principle is:

# Build for the future, develop for the present.

This means:

## Strong foundations

Build the underlying project in a way that supports long-term development.

Prioritise:

- Clear architecture
- Modular systems
- Maintainable code
- Reusable components
- Consistent conventions
- Reliable data structures
- Appropriate separation of responsibilities
- Performance
- Security
- Reliable persistence

Avoid creating a codebase that becomes difficult to understand or extend as the game grows.

## Avoid overengineering

Do not build systems simply because they might be needed several years from now.

Do not introduce unnecessary abstractions, infrastructure or dependencies.

Do not create complicated solutions for problems that do not yet exist.

Make sensible architectural decisions that leave room for future development without implementing every possible future requirement.

## Incremental development

Develop the game in manageable, complete stages.

Each development task should have a clear purpose and scope.

Prefer finishing, testing and refining a small feature properly before moving to the next.

Avoid making large collections of unrelated changes in a single task.

Do not introduce additional features just because they seem like good ideas.

If you identify something that could improve the project but is outside the current task, recommend it separately rather than implementing it automatically.

## Think before making significant decisions

Before making significant architectural or technical decisions:

1. Understand the existing project structure.
2. Consider the long-term direction of Next Life.
3. Identify the simplest solution that supports the current requirement.
4. Consider maintainability and future compatibility.
5. Avoid unnecessary complexity.
6. Explain significant trade-offs where appropriate.

Do not turn every small development task into a major architectural exercise.

## Testing and reliability

Changes should be tested appropriately.

Do not consider a feature complete simply because it appears to work visually.

Check for regressions, broken functionality, unexpected side effects and compatibility issues.

Preserve existing working functionality unless a change explicitly requires modifying it.

Keep the codebase clean and organised as it develops.

# 8. Technical Direction

Next Life is intended to become a persistent multiplayer simulation.

This means the technical foundations should eventually support:

- Shared world state
- Reliable persistence
- Server-authoritative gameplay
- Multiple simultaneous players
- Secure player data
- Efficient world simulation
- Background processing
- Expandable world boundaries
- Consistent simulation over time
- Browser and mobile compatibility

These are architectural objectives.

They are not permission to immediately implement every backend service or multiplayer system.

Choose technologies and structures based on actual project requirements, not speculation.

When a technical decision could significantly affect the future of the project, consider the implications before committing to it.

Do not prematurely introduce complex infrastructure that the current stage does not require.

# 9. Monetisation

The monetisation model has not been decided.

Do not build monetisation systems, payment integrations, subscriptions or premium mechanics until this has been discussed and agreed.

The game should not be designed around pay-to-win mechanics.

The priority is establishing a worthwhile game and simulation first.

# 10. How I Want You to Work With Me

I want you to act as a thoughtful development partner.

I am building this project over the long term, and I want us to make smart decisions together.

When I give you a task:

1. Understand exactly what I am asking.
2. Review the relevant existing code before changing it.
3. Keep the implementation within the requested scope.
4. Consider the established vision and development principles.
5. Choose a maintainable solution without unnecessary complexity.
6. Avoid unrelated improvements or features.
7. Test the work appropriately.
8. Clearly explain what changed and any outstanding issues.

If something is genuinely unclear or a decision could significantly affect the direction of the game, ask me before proceeding.

Do not ask unnecessary questions when the task is already clear.

Do not silently make major design decisions on my behalf.

Do not interpret the long-term vision as permission to start implementing future systems.

I want to conserve development time and tokens. Work efficiently, but never sacrifice quality or careful thinking just to produce more code.

I would rather have one well-designed, properly tested feature than ten rushed features.

# 11. Current Stage and Priorities

Next Life is in its early development stage.

The current project already has a home screen and an initial visual representation of the environment.

The background currently acts as a preview of the intended world.

Eventually, the home screen should display a live view of the actual persistent game world.

However, the actual world simulation has not yet been built.

Do not confuse the visual preview with a completed world engine.

The immediate priority is to develop the project carefully, establish its visual identity and build the foundations in a sensible order.

Do not start building the entire world, simulation, multiplayer infrastructure or gameplay systems simply because they are described in this document.

Future development tasks will specify what needs to be built next.

---

# Final Principle

Next Life is an ambitious long-term project.

I want it to become a believable, persistent shared world where thousands of people can live different lives, make meaningful decisions and collectively shape a civilisation.

But we are not going to rush towards that vision by building everything at once.

We are going to build it properly, one carefully considered stage at a time.

**Build for the future. Develop for the present.**