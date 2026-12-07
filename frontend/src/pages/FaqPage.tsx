import { Link } from 'react-router-dom'
import type { ReactNode } from 'react'
import { PolicyLayout } from '../components/legal/PolicyLayout'

const FAQS: { q: string; a: ReactNode }[] = [
  {
    q: '¿Cuánto tarda en llegar mi pedido?',
    a: (
      <>
        Normalmente entre 5 y 12 días hábiles dentro de Estados Unidos, y más si viene de un almacén internacional.
        Más detalles en{' '}
        <Link to="/shipping" className="underline hover:text-blush-600">
          Envíos y entregas
        </Link>
        .
      </>
    ),
  },
  {
    q: '¿Cuánto cuesta el envío?',
    a: 'El envío estándar ya está incluido en el precio de cada producto; no hay cargos de envío aparte.',
  },
  {
    q: '¿Necesito una cuenta para comprar?',
    a: (
      <>
        No. Puedes comprar como invitado con solo tu correo. Para ver tu pedido después, usa{' '}
        <Link to="/order-lookup" className="underline hover:text-blush-600">
          Rastrear mi pedido
        </Link>{' '}
        con el número que te enviamos por correo.
      </>
    ),
  },
  {
    q: '¿Cómo rastreo mi paquete?',
    a: 'Cuando tu pedido sale te enviamos el número de rastreo por correo. También aparece en el detalle de tu pedido con un botón para rastrearlo.',
  },
  {
    q: '¿Mi pedido puede llegar en varios paquetes?',
    a: 'Sí. Si compras artículos de distintos proveedores, cada uno envía su parte por separado.',
  },
  {
    q: '¿Puedo cancelar mi pedido?',
    a: 'Sí, mientras no lo hayamos comprado al proveedor. Hazlo desde el detalle del pedido y el reembolso es automático.',
  },
  {
    q: '¿Cómo devuelvo un producto?',
    a: (
      <>
        Tienes 30 días desde la entrega. Pide la devolución desde el detalle de tu pedido. Consulta las condiciones en{' '}
        <Link to="/returns" className="underline hover:text-blush-600">
          Cambios y devoluciones
        </Link>
        .
      </>
    ),
  },
  {
    q: '¿Qué formas de pago aceptan?',
    a: 'Tarjetas de crédito y débito, procesadas de forma segura por Stripe. AISH nunca ve ni guarda los datos completos de tu tarjeta.',
  },
  {
    q: '¿Por qué me cobraron impuestos?',
    a: 'En algunos estados de EE. UU. la ley nos obliga a cobrar impuesto de venta. Se calcula según tu dirección de envío y lo ves antes de pagar.',
  },
  {
    q: '¿Cómo elijo mi talla?',
    a: 'Cada producto muestra las tallas del proveedor. Las medidas pueden variar entre marcas: si tienes dudas, escríbenos antes de comprar.',
  },
]

export function FaqPage() {
  return (
    <PolicyLayout
      title="Preguntas frecuentes"
      description="Respuestas sobre envíos, pagos, cancelaciones y devoluciones en AISH."
      showTemplateNotice={false}
    >
      <div className="divide-y divide-ink-100 rounded-2xl border border-ink-100 bg-white">
        {FAQS.map((faq) => (
          <details key={faq.q} className="group px-5 py-4">
            <summary className="cursor-pointer list-none font-medium text-ink-900 marker:hidden">
              <span className="flex items-center justify-between gap-4">
                {faq.q}
                <span className="text-ink-400 transition-transform group-open:rotate-45">+</span>
              </span>
            </summary>
            <p className="mt-2 text-ink-600">{faq.a}</p>
          </details>
        ))}
      </div>
      <p>
        ¿No encontraste tu respuesta?{' '}
        <Link to="/contact" className="underline hover:text-blush-600">
          Escríbenos
        </Link>
        .
      </p>
    </PolicyLayout>
  )
}
