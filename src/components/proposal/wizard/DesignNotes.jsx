import React from 'react'
export default function DesignNotes({rationale,noteProblem,onChange}){
  return (<section className="mt-6 border-t border-[#e5e3dd] pt-5">
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor="design-rationale" className="text-base font-semibold tracking-tight text-[#1b1a1a]">Design notes</label>
            <span className="text-xs text-[#686863]">Optional</span>
          </div>
          <p id="design-hint" className="mt-1 text-sm text-[#545953]">What influenced your design? A sentence or two is enough. Skip anything you’ve already covered.</p>
          <textarea id="design-rationale" rows={3} value={rationale}
            aria-describedby="design-hint design-use" aria-invalid={!!noteProblem}
            placeholder="We turned the room round to give the projector more throw and make better use of the space behind the seats."
            onChange={event => onChange(event.target.value)}
            className="mt-3 block w-full resize-y rounded-xl border border-[#dadbd6] bg-[#fafaf8] px-4 py-3 text-base leading-relaxed text-[#1b1a1a] placeholder:text-[#797a74] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#315340] [field-sizing:content] min-h-24 max-h-72"/>
          <p id="design-use" className="mt-2 text-xs leading-5 text-[#545953]">ADI uses these notes to explain your choices in this proposal. Leave out private details and pricing.</p>
        </section>)
}
