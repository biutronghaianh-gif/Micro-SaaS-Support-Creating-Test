export function AnswerKeyTable({ rows }: { rows: readonly string[][] }) {
  const [head, ...body] = rows;
  return (
    <table className="w-full border-collapse text-center text-xs">
      <thead>
        <tr className="bg-brand-700 text-white print:bg-white print:text-black">
          {head!.map((cell, i) => (
            <th key={cell} scope="col" className="border-brand-800 border px-3 py-2 font-mono font-bold print:py-1">
              {i === 0 ? cell : `Mã ${cell}`}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {body.map(([number, ...letters]) => (
          <tr key={number} className="even:bg-canvas break-inside-avoid">
            <th scope="row" className="border-line border px-3 py-2 font-semibold whitespace-nowrap print:py-0.5">
              Câu {number}
            </th>
            {letters.map((letter, i) => (
              <td key={i} className="border-line text-brand-800 border px-3 py-2 font-mono font-bold print:py-0.5 print:text-black">
                {letter}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
