import { Link } from 'react-router-dom'

export function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
      <div className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-800">
        <strong className="font-semibold">Aviso:</strong> Este documento es una plantilla de referencia y debe ser
        revisado por un abogado antes de publicarse, ajustándolo a la legislación de tu país.
      </div>

      <h1 className="mt-8 font-display text-3xl text-ink-900">Términos y condiciones</h1>
      <p className="mt-2 text-sm text-ink-500">Última actualización: 6 de septiembre de 2026</p>

      <div className="mt-8 space-y-8 text-sm leading-relaxed text-ink-600">
        <section>
          <h2 className="font-display text-lg text-ink-900">1. Objeto y aceptación</h2>
          <p className="mt-2">
            Estos Términos y Condiciones regulan el acceso y uso del sitio web de AISH (en adelante, "el
            Sitio"), operado por <strong className="font-semibold">OCA HOLDING GROUP, LLC</strong>, una compañía de
            responsabilidad limitada (LLC) constituida bajo las leyes del Estado de Wyoming, Estados Unidos, con
            domicilio en 30 N Gould St, STE R, Sheridan, WY 82801, USA, y la compra de productos a través de él. Al
            crear una cuenta, navegar por el catálogo o realizar un pedido, aceptas quedar vinculado por estos
            términos. Si no estás de acuerdo, te pedimos que no uses el Sitio.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg text-ink-900">2. Naturaleza del servicio (dropshipping)</h2>
          <p className="mt-2">
            AISH opera bajo un modelo de dropshipping: no fabricamos ni almacenamos la mayoría de los
            productos que vendemos. Cuando realizas una compra, tu pedido se envía directamente por proveedores
            externos (incluyendo, entre otros, AliExpress, Amazon, Shein y eBay) desde su origen hasta tu dirección
            de envío. Esto implica que:
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Los tiempos de entrega son variables y dependen del proveedor, la ubicación de origen y la aduana del país de destino, pudiendo oscilar entre unos pocos días y varias semanas.</li>
            <li>Las imágenes, tallas y descripciones de los productos provienen de los proveedores originales y pueden presentar pequeñas variaciones respecto al artículo recibido.</li>
            <li>Un mismo pedido puede llegar en más de un paquete y en fechas distintas si incluye artículos de proveedores diferentes.</li>
          </ul>
        </section>

        <section>
          <h2 className="font-display text-lg text-ink-900">3. Cuentas de usuario</h2>
          <p className="mt-2">
            Puedes comprar como invitado (solo con tu correo electrónico) o crear una cuenta con tu correo,
            contraseña y, opcionalmente, tu nombre. Eres responsable de mantener la confidencialidad de tus credenciales y de toda actividad
            realizada desde tu cuenta. Por motivos de seguridad y para prevenir fraudes, algunas funciones —como
            finalizar una compra— pueden requerir que confirmes previamente tu correo electrónico.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg text-ink-900">4. Precios y pagos</h2>
          <p className="mt-2">
            Los precios se muestran en la moneda indicada en el Sitio e incluyen el envío estándar. Los impuestos
            de venta que correspondan según tu dirección de envío se calculan y se muestran antes de pagar. El pago se procesa de forma segura a través de Stripe, un proveedor de pagos
            externo; AISH no almacena los datos completos de tu tarjeta. Nos reservamos el derecho de
            modificar precios y disponibilidad de productos sin previo aviso, sin afectar a pedidos ya confirmados.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg text-ink-900">5. Envíos y aduanas</h2>
          <p className="mt-2">
            Al ser productos enviados desde el extranjero, tu pedido puede estar sujeto a aranceles, impuestos de
            importación o gastos de gestión aduanera que corren por cuenta del comprador, según la normativa de tu
            país. Te recomendamos verificar la normativa aduanera aplicable antes de comprar.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg text-ink-900">6. Cancelaciones, devoluciones y reembolsos</h2>
          <p className="mt-2">
            Puedes cancelar un pedido mientras se encuentre en estado "pendiente", "pagado" o "en proceso" desde tu
            cuenta. Si el pedido ya fue cobrado, la cancelación genera un reembolso a través de Stripe, cuyo tiempo
            de acreditación depende de tu banco o entidad emisora. Una vez que el pedido ha sido enviado o entregado,
            la cancelación desde el Sitio ya no está disponible; en ese caso, contáctanos para evaluar devoluciones
            conforme a la normativa de protección al consumidor de tu país.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg text-ink-900">7. Propiedad intelectual</h2>
          <p className="mt-2">
            El contenido propio del Sitio (marca, diseño, textos y logotipos de AISH) es propiedad de OCA HOLDING
            GROUP, LLC. Las imágenes y descripciones de productos pertenecen a sus respectivos proveedores o
            fabricantes y se usan con fines exclusivamente informativos.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg text-ink-900">8. Limitación de responsabilidad</h2>
          <p className="mt-2">
            AISH actúa como intermediario entre el comprador y los proveedores externos. En la medida
            permitida por la ley, no garantizamos que el Sitio esté libre de errores ni asumimos responsabilidad por
            retrasos, pérdidas o daños derivados de eventos fuera de nuestro control razonable, incluyendo demoras
            logísticas o aduaneras de terceros.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg text-ink-900">9. Ley aplicable</h2>
          <p className="mt-2">
            Estos términos se rigen por las leyes del Estado de Wyoming, Estados Unidos, sin perjuicio de los
            derechos imperativos que la ley de tu país de residencia pueda reconocerte como consumidor.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg text-ink-900">10. Contacto</h2>
          <p className="mt-2">
            Si tienes dudas sobre estos Términos y Condiciones, escríbenos a{' '}
            <a href="mailto:legal@aishmoda.com" className="text-blush-600 hover:underline">legal@aishmoda.com</a>, o
            por correo postal a OCA HOLDING GROUP, LLC, 30 N Gould St, STE R, Sheridan, WY 82801, USA.
          </p>
        </section>
      </div>

      <p className="mt-10 text-center text-sm text-ink-500">
        <Link to="/" className="font-medium text-blush-600 hover:underline">
          Volver al inicio
        </Link>
      </p>
    </div>
  )
}
