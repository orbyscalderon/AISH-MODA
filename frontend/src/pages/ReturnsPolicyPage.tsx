import { Link } from 'react-router-dom'
import { PolicyLayout, PolicySection, SUPPORT_EMAIL } from '../components/legal/PolicyLayout'

export function ReturnsPolicyPage() {
  return (
    <PolicyLayout
      title="Cambios y devoluciones"
      description="Cómo devolver un producto comprado en AISH y cuándo recibes tu reembolso."
      updated="6 de diciembre de 2026"
    >
      <PolicySection title="Plazo">
        <p>
          Puedes solicitar una devolución dentro de los <strong className="font-semibold">30 días</strong> siguientes a
          la entrega de tu pedido.
        </p>
      </PolicySection>

      <PolicySection title="Cancelar antes del envío">
        <p>
          Mientras tu pedido no se haya comprado al proveedor, puedes cancelarlo tú mismo desde el detalle del pedido y
          recibes el reembolso completo de forma automática. Una vez comprado al proveedor ya no se puede cancelar,
          pero sí devolver cuando lo recibas.
        </p>
      </PolicySection>

      <PolicySection title="Condiciones">
        <ul className="list-disc space-y-1 pl-5">
          <li>El artículo debe estar sin usar, sin lavar y con sus etiquetas originales.</li>
          <li>
            Por higiene, no aceptamos devoluciones de ropa interior, trajes de baño, maquillaje o productos de belleza
            abiertos, salvo que lleguen dañados o equivocados.
          </li>
          <li>Los artículos en liquidación o marcados como venta final no admiten devolución.</li>
        </ul>
      </PolicySection>

      <PolicySection title="Cómo solicitarla">
        <ol className="list-decimal space-y-1 pl-5">
          <li>
            Abre tu pedido en{' '}
            <Link to="/account/orders" className="underline hover:text-blush-600">
              Mis pedidos
            </Link>{' '}
            (o en{' '}
            <Link to="/order-lookup" className="underline hover:text-blush-600">
              Rastrear mi pedido
            </Link>{' '}
            si compraste sin cuenta) y pulsa <em>Solicitar devolución</em>.
          </li>
          <li>Te enviamos por correo la dirección y las instrucciones de devolución.</li>
          <li>Cuando recibimos el artículo y comprobamos su estado, procesamos el reembolso.</li>
        </ol>
      </PolicySection>

      <PolicySection title="Costos de devolución">
        <p>
          Si el artículo llegó dañado, defectuoso o no es lo que pediste, el envío de devolución corre por nuestra
          cuenta. En cualquier otro caso (por ejemplo, si cambiaste de opinión o la talla no te quedó), el costo del
          envío de devolución lo cubres tú.
        </p>
      </PolicySection>

      <PolicySection title="Reembolsos">
        <p>
          Reembolsamos al método de pago original. Según tu banco, el dinero puede tardar de 5 a 10 días hábiles en
          verse reflejado. Te avisamos por correo cuando lo procesamos.
        </p>
      </PolicySection>

      <PolicySection title="Cambios de talla o color">
        <p>
          Como cada pedido se compra directamente al proveedor, no hacemos cambios directos: devuelve el artículo y haz
          un pedido nuevo con la talla o el color que quieras.
        </p>
      </PolicySection>

      <PolicySection title="¿Dudas?">
        <p>
          Escríbenos a{' '}
          <a href={`mailto:${SUPPORT_EMAIL}`} className="underline hover:text-blush-600">
            {SUPPORT_EMAIL}
          </a>{' '}
          o usa el{' '}
          <Link to="/contact" className="underline hover:text-blush-600">
            formulario de contacto
          </Link>
          .
        </p>
      </PolicySection>
    </PolicyLayout>
  )
}
