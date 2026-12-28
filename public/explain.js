// Explain the question put to the chamber, independent of the result or member's position.
function explainVote(question, chamber) {
  const text = String(question || '').toLowerCase().replace(/\s+/g,' ').trim();
  // Congress.gov actions can prefix the motion with a status or a member's name.
  const q = text.replace(/^.*?(?:in (?:house|senate): |(?:mr|mrs|ms|dr)\. [^:]+? moved to )/, match =>
    match.endsWith('moved to ') ? 'motion to ' : '');
  const motion = q.replace(/^on (?:the )?/, '').replace(/^(?:the )?motion (?:to )?/, '');
  if (/^(?:lay .* on the table|table\b)/.test(motion)) {
    if (/to recommit/.test(motion)) return 'A yes vote would block the attempt to send the measure back to committee.';
    if (/reconsider/.test(motion)) return 'A yes vote would block another vote on the earlier decision, leaving it in place.';
    if (/amendment/.test(motion)) return 'A yes vote would set the proposed change aside, effectively defeating it.';
    return 'A yes vote would set the pending proposal aside, effectively defeating it.';
  }
  if (/^(?:vote to )?recommit\b/.test(motion)) {
    if (/with instructions|forthwith/.test(motion)) return 'A yes vote would send the measure back to committee with directions on what to do next, such as returning it with a specific change.';
    return 'A yes vote would send the measure back to committee. That could delay it or stop it from getting a final vote.';
  }
  if (/^(?:invoke cloture|cloture\b)/.test(motion)) {
    if (/motion to proceed/.test(motion)) return 'A yes vote would limit debate on whether to take up the measure. The Senate would still have to decide whether to consider it.';
    return 'A yes vote would limit further debate and move the Senate toward a decision on the pending question.';
  }
  if (/^proceed\b/.test(motion)) return 'A yes vote would let the chamber begin considering the proposal. Passage would require a separate vote.';
  if (/^reconsider\b/.test(motion)) return 'A yes vote would reopen an earlier decision so the chamber could vote on it again.';
  if (/^(?:ordering |order )?(?:the )?previous question/.test(motion)) return 'A yes vote would end debate, block further changes and move to a vote on the pending question.';
  if (/^suspend the rules/.test(motion)) {
    const action = /and concur/.test(motion) ? 'accept the Senate’s changes' :
      /and (?:agree|adopt)/.test(motion) ? 'approve the resolution' :
      /and pass/.test(motion) ? 'pass the measure' : 'set aside the usual rules';
    return 'A yes vote would '+action+' under a fast-track House procedure that requires two-thirds of those voting yes or no.';
  }
  if (/^(?:agreeing to |agree to |adoption of |adopt )?(?:the )?conference report/.test(motion))
    return 'A yes vote would approve the compromise negotiated by House and Senate members.';
  if (/^(?:concur|agree(?:ing)? to (?:the )?(?:house|senate) amendment)/.test(motion))
    return /with (?:a further |an? )?amendment/.test(motion) ? 'A yes vote would accept the other chamber’s changes with further edits, sending the revised text back for approval.' : 'A yes vote would accept changes made by the other chamber.';
  if (/^(?:agreeing to |adoption of |adopt |agree to )?(?:the |an? )?amendment/.test(motion))
    return 'A yes vote would approve the proposed change to the text. The underlying measure could still fail.';
  if (/^waive/.test(motion)) return 'A yes vote would let the chamber set aside the specified rule so the proposal can move forward.';
  if (/^(?:overrid|passage .*objections|passage .*veto|pass .*objections)/.test(motion))
    return 'A yes vote would support passing the measure despite a presidential veto. Both chambers must reach a two-thirds majority to override it.';
  if (/^(?:passage\b|passing\b|pass\b|passed (?:house|senate)\b)/.test(motion))
    return 'A yes vote would approve this version of the measure in '+(chamber==='Senate'?'the Senate.':chamber==='House'?'the House.':'this chamber.');
  if (/^(?:agreeing to |adoption of |adopt |agree to )?(?:the |a )?(?:joint |concurrent )?resolution/.test(motion))
    return 'A yes vote would approve the resolution in this chamber.';
  if (/^(?:commit|refer)\b/.test(motion)) return 'A yes vote would send the proposal to a committee for review.';
  if (/^adjourn\b/.test(motion)) return 'A yes vote would end the current sitting of the chamber.';
  return '';
}
