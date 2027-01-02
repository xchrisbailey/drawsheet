# Drawsheet

Organizes recurring singles and doubles tennis leagues outside USTA/UTR, turning player availability into confirmed league-day lineups, schedules, and standings.

## Language

### Structure

**League**:
A recurring singles or doubles tennis competition run by one or more **Organizers** in either a **Team** or **Pool** format.
_Avoid_: Club, group, tournament

**Gender Category**:
Whether a **League** is Men's, Women's, Mixed, or Open; Mixed applies only to doubles and pairs one man with one woman on each side, while Open has no pairing rule.
_Avoid_: Division, gender format, league type

**Organizer**:
A person who creates and administers one or more **Leagues**; multiple **Organizers** share equal authority over a **League**. Organizer access is invite-only, granted via a single-use platform Organizer invite or a **League** co-organizer invite.
_Avoid_: Admin, coordinator, commissioner

**Season**:
One bounded run of a **League** with start and end dates, a schedule of **League Days**, and its own standings.
_Avoid_: Session, term, cycle

**Player account**:
An adult's sign-in for personal availability, recruitment and private results across Leagues. A person can also be an Organizer. Each role grants separate permissions.

**Player link**:
The association between one Player account and one League's Player record. A Player account can link one record per League. An Organizer can issue a single-use **Claim link** for an existing record. Leaving a roster keeps the link; unlinking ends account access to that record.

**Recruitment listing**:
A Season's published invitation to join or apply, with a regular roster capacity and a separate switch for Sub List enrollment. The Open Gender Category says nothing about recruitment.

**Application**:
A request for a regular spot. A full roster puts the applicant on the waitlist. An Organizer can approve a waitlisted applicant when a spot opens.

**Sub List enrollment**:
A request to volunteer for one Season. Organizer approval makes a volunteer eligible for Match offers without changing regular roster assignments.


**Player**:
A person who competes in a **League** and may carry an optional organizer-assigned skill label.
_Avoid_: Member, participant, user

**Player gender**:
A **Player**'s gender as set by an **Organizer** (Man, Woman or Not set), used only to pair **Leagues** whose **Gender Category** is Mixed, and never shown to **Players**.
_Avoid_: Sex, sex field

**Team**:
A fixed roster of **Players** that competes together across a **Season** in a team-format **League**.
_Avoid_: Squad, side, group

**Player Pool**:
The roster of individual **Players** in a pool-format **League**, who are paired onto courts each **League Day** without fixed **Teams**.
_Avoid_: Open group, roster, waitlist

### Play & Scheduling

**League Day**:
A single scheduled date within a **Season** when a **League**'s **Matches** are played.
_Avoid_: Match day, week, round

**Team Match**:
A scheduled head-to-head contest between two **Teams** on a **League Day**, made up of a fixed number of **Lines**.
_Avoid_: Fixture, tie, dual match

**Line**:
A numbered slot within a **Team Match** (such as Doubles 1 or Singles 2), optionally paired with a court and start time.
_Avoid_: Court slot, flight, position

**Match**:
An individual singles or doubles contest played on a court on a **League Day** — either one **Line** of a **Team Match**, or a standalone pairing in a pool-format **League**.
_Avoid_: Game, bout, pairing

**Lineup**:
The published **Player** assignments for a **League Day** — for a **Team** across its **Lines**, or across the day's **Matches** in a pool-format **League**.
_Avoid_: Draw, sheet, roster

**Bye**:
A **League Day** on which a **Team** (in an odd-team schedule) or an available **Player** (in an oversubscribed **Player Pool**) is not scheduled to play; pool **Players** on a **Bye** receive priority on the next **League Day**.
_Avoid_: Waitlist, sit-out, off-week

### Availability & Subs

**Availability**:
A **Player**'s yes, no, or maybe response for a specific **League Day**.
_Avoid_: RSVP, attendance, check-in

**Sub**:
A **Player** who fills an open **Lineup** spot for an unavailable **Player**, drawn from the **Sub List**, an idle regular **Player**, or an ad-hoc guest.
_Avoid_: Substitute, spare, ringer, alternate

**Sub List**:
The **League**-level roster of **Subs** kept separate from regular **Team** rosters and the **Player Pool**.
_Avoid_: Reserve pool, backup list

### Fees

**Fee**:
The amount a **Player** owes to play in a **Season**, set by the **League** as a default and optionally overridden per **Season**; a **League** may have no **Fee**.
_Avoid_: Dues, cost, price, charge

**Season Fee**:
A **Fee** paid once, upfront, to play a whole **Season**.
_Avoid_: Membership, registration fee, upfront cost

**Per-Play Fee**:
A **Fee** owed for each **League Day** a **Player** actually plays, whether regular or **Sub**; a **Season Fee** **League** may also set one for **Subs**.
_Avoid_: Drop-in fee, court fee, weekly fee
