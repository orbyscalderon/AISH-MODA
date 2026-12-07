import { Link } from 'react-router-dom'
import { PolicyLayout, PolicySection } from '../components/legal/PolicyLayout'

type Row = [string, string, string, string, string]

const CLOTHING: Row[] = [
  ['XS', '0–2', '31–32', '24–25', '34–35'],
  ['S', '4–6', '33–34', '26–27', '36–37'],
  ['M', '8–10', '35–36', '28–29', '38–39'],
  ['L', '12–14', '37–39', '30–32', '40–42'],
  ['XL', '16', '40–42', '33–35', '43–45'],
  ['XXL', '18', '43–45', '36–38', '46–48'],
]

const SHOES: [string, string, string, string][] = [
  ['5', '35', '3', '8.7'],
  ['6', '36', '4', '9.1'],
  ['7', '37–38', '5', '9.4'],
  ['8', '38–39', '6', '9.8'],
  ['9', '40', '7', '10.1'],
  ['10', '41', '8', '10.4'],
]

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[420px] text-left text-sm">
        <thead>
          <tr className="border-b border-ink-200 text-ink-500">
            {head.map((h) => (
              <th key={h} className="py-2 pr-4 font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[0]} className="border-b border-ink-100">
              {r.map((c, i) => (
                <td key={i} className={`py-2 pr-4 ${i === 0 ? 'font-semibold text-ink-800' : ''}`}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function SizeGuidePage() {
  return (
    <PolicyLayout
      title="Guía de tallas"
      description="Tabla de tallas de ropa y calzado de mujer en AISH, con medidas en pulgadas."
      updated="6 de diciembre de 2026"
    >
      <PolicySection title="Cómo medirte">
        <ul className="list-disc space-y-1 pl-5">
          <li><strong>Busto:</strong> alrededor de la parte más llena del pecho, con la cinta horizontal.</li>
          <li><strong>Cintura:</strong> alrededor de la parte más estrecha, por encima del ombligo.</li>
          <li><strong>Cadera:</strong> alrededor de la parte más ancha de la cadera.</li>
        </ul>
        <p>
          Si quedas entre dos tallas, te recomendamos la mayor. Cada producto puede tener un corte distinto: revisa
          también la descripción y las reseñas.
        </p>
      </PolicySection>

      <PolicySection title="Ropa de mujer (pulgadas)">
        <Table head={['Talla', 'US', 'Busto', 'Cintura', 'Cadera']} rows={CLOTHING} />
      </PolicySection>

      <PolicySection title="Calzado de mujer">
        <Table head={['US', 'EU', 'UK', 'Largo del pie (in)']} rows={SHOES} />
      </PolicySection>

      <PolicySection title="¿No te quedó?">
        <p>
          Puedes solicitar un cambio o devolución dentro de los 30 días. Consulta{' '}
          <Link to="/returns" className="text-blush-600 underline">Cambios y devoluciones</Link>.
        </p>
      </PolicySection>
    </PolicyLayout>
  )
}
