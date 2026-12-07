import { Link } from 'react-router-dom'
import { PolicyLayout, PolicySection, SUPPORT_EMAIL } from '../components/legal/PolicyLayout'

export function ShippingPolicyPage() {
  return (
    <PolicyLayout
      title="Envíos y entregas"
      description="Tiempos de entrega, costos de envío y seguimiento de pedidos en AISH."
      updated="6 de diciembre de 2026"
    >
      <PolicySection title="Cómo se envía tu pedido">
        <p>
          AISH trabaja con proveedores internacionales (como Shein, AliExpress, Amazon y eBay). Cuando confirmas tu
          compra, hacemos el pedido al proveedor y él lo envía directamente a tu dirección. Por eso un pedido con
          artículos de distintos proveedores puede llegar en varios paquetes y en fechas diferentes.
        </p>
      </PolicySection>

      <PolicySection title="Costo de envío">
        <p>
          El envío estándar ya está incluido en el precio de cada producto: no cobramos un cargo de envío aparte. Los
          impuestos de venta, si aplican a tu estado, se calculan al momento del pago.
        </p>
      </PolicySection>

      <PolicySection title="Tiempos estimados">
        <ul className="list-disc space-y-1 pl-5">
          <li>Preparación del pedido: 1 a 3 días hábiles después del pago.</li>
          <li>Envío dentro de Estados Unidos: normalmente 5 a 12 días hábiles.</li>
          <li>Envíos desde almacenes internacionales: normalmente 10 a 25 días hábiles.</li>
        </ul>
        <p>
          Son estimaciones del proveedor y de la paquetería; pueden alargarse en temporadas altas, por clima o por
          revisiones de aduana.
        </p>
      </PolicySection>

      <PolicySection title="Seguimiento">
        <p>
          Cuando tu pedido sale, te enviamos un correo con el número de rastreo. También puedes verlo en{' '}
          <Link to="/account/orders" className="underline hover:text-blush-600">
            Mis pedidos
          </Link>{' '}
          o, si compraste sin cuenta, en{' '}
          <Link to="/order-lookup" className="underline hover:text-blush-600">
            Rastrear mi pedido
          </Link>
          .
        </p>
      </PolicySection>

      <PolicySection title="Destinos">
        <p>
          Enviamos a las direcciones que acepta cada proveedor. Si un artículo no puede enviarse a tu dirección, te
          avisamos por correo y te reembolsamos ese artículo completo.
        </p>
      </PolicySection>

      <PolicySection title="Paquetes retrasados o perdidos">
        <p>
          Si tu pedido no llega 10 días después de la fecha estimada, o el rastreo indica que se perdió, escríbenos a{' '}
          <a href={`mailto:${SUPPORT_EMAIL}`} className="underline hover:text-blush-600">
            {SUPPORT_EMAIL}
          </a>{' '}
          y lo resolvemos con un reenvío o un reembolso.
        </p>
      </PolicySection>
    </PolicyLayout>
  )
}
