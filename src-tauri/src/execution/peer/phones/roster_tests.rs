use super::*;

fn agent(id: &str, light: &str) -> AgentEntry {
    AgentEntry {
        workspace_id: id.into(),
        light: light.into(),
        ..AgentEntry::default()
    }
}

#[test]
fn the_first_list_goes_whole_and_then_only_what_changed() {
    let roster = Roster::default();
    assert!(roster.agents().is_none());
    let first = roster.replace(vec![agent("a", "working"), agent("b", "stopped")]);
    assert!(matches!(&first[..], [Event::Agents { agents }] if agents.len() == 2));
    assert!(roster
        .replace(vec![agent("a", "working"), agent("b", "stopped")])
        .is_empty());
    let changed = roster.replace(vec![agent("a", "ready"), agent("c", "working")]);
    assert_eq!(
        changed,
        [
            Event::AgentGone {
                workspace_id: "b".into()
            },
            Event::Agent {
                agent: agent("a", "ready").into()
            },
            Event::Agent {
                agent: agent("c", "working").into()
            },
        ]
    );
}

#[test]
fn a_phone_hears_what_it_missed_only_if_it_still_stands() {
    let roster = Roster::default();
    roster.replace(vec![
        agent("asking", ATTENTION),
        agent("answered", "working"),
        agent("done", "ready"),
    ]);
    let seen = roster
        .raise("asking", "Asks", AlertKind::Question, "first", 1_000)
        .seq;
    let finished = roster
        .raise("done", "Done", AlertKind::Finished, "", 2_000)
        .seq;
    roster.raise("answered", "Answered", AlertKind::Question, "", 3_000);
    let asked = roster
        .raise("asking", "Asks", AlertKind::Question, "second", 4_000)
        .seq;
    let seqs = |since| {
        roster
            .missed(since)
            .iter()
            .map(|a| a.seq)
            .collect::<Vec<_>>()
    };
    // An agent's older alert is replaced by its newer one.
    assert_eq!(seqs(0), [finished, asked]);
    assert_eq!(seqs(seen), [finished, asked]);
    assert_eq!(seqs(finished), [asked]);
    assert!(seqs(asked).is_empty());
}

#[test]
fn numbers_go_up_even_when_the_clock_doesnt() {
    let roster = Roster::default();
    let a = roster.raise("a", "A", AlertKind::Question, "", 5_000).seq;
    let b = roster.raise("a", "A", AlertKind::Question, "", 5_000).seq;
    roster.clear();
    let c = roster.raise("a", "A", AlertKind::Question, "", 4_000).seq;
    assert!(a < b && b < c);
}

#[test]
fn a_long_text_is_cut_on_a_character() {
    let alert = Roster::default().raise("a", "A", AlertKind::Question, &"é".repeat(900), 1);
    assert_eq!(alert.text.chars().count(), MAX_TEXT);
}
