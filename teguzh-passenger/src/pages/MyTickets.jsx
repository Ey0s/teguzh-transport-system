import { useState, useEffect } from 'react';
import { Ticket, QrCode, Download, Bus } from 'lucide-react';
import { ticketsApi } from '../api/tickets.js';
import { useLang } from '../context/LanguageContext.jsx';
import { normalizeTicket } from '../api/normalizer.js';
import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import Modal from '../components/Modal.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import LoadingSpinner from '../components/LoadingSpinner.jsx';
import styles from './MyTickets.module.css';

export default function MyTickets() {
  const { t } = useLang();
  const [tickets, setTickets] = useState([]);
  const [qrCodes, setQrCodes] = useState({});
  const [loading, setLoading] = useState(true);
  const [selectedTicket, setSelectedTicket] = useState(null);

  useEffect(() => {
    async function loadTickets() {
      setLoading(true);
      try {
        const res = await ticketsApi.getMyTickets();
        const list = res.data?.tickets || res.data || [];
        setTickets(list);
      } catch (err) {
        setTickets([]);
      } finally {
        setLoading(false);
      }
    }
    loadTickets();
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all(tickets.map(async (ticket) => [
      ticket.id,
      await QRCode.toDataURL(ticket.qr_code || ticket.ticket_number, { margin: 1, width: 400 }),
    ])).then((entries) => {
      if (active) setQrCodes(Object.fromEntries(entries));
    }).catch(() => {});
    return () => { active = false; };
  }, [tickets]);

  const handleDownloadTicket = (ticket) => {
    const tData = normalizeTicket(ticket);
    const text = `
=========================================
          ${t('digitalBoardingPass')}
=========================================
${t('ticketNumber')}: ${tData.ticket_number}
${t('statusLabel')}: ${tData.status}
${t('issued')}: ${tData.issued_at}

${t('route')}: ${tData.origin} -> ${tData.destination}
${t('boardingCity')}: ${tData.boarding_city}
${t('departureTime')}: ${tData.departure_date} at ${tData.departure_time}
${t('seatsLabel')}: #${tData.seat_number}
${t('certifiedOperator')}: ${tData.company_name}
${t('busPlate')}: ${tData.plate_number || 'N/A'}

${t('totalPrice')}: ${tData.total_price} ETB

${t('boardingQrHint')}
=========================================
    `.trim();

    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Teguzh_Ticket_${tData.ticket_number}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const getQrValue = (ticket) => ticket.qr_code || ticket.ticket_number;

  const handleDownloadPdf = async (ticket) => {
    const tData = normalizeTicket(ticket);
    const pdf = new jsPDF();
    const qrDataUrl = await QRCode.toDataURL(getQrValue(tData), { margin: 1, width: 220 });
    const pageWidth = pdf.internal.pageSize.getWidth();
    pdf.setFillColor(15, 23, 42);
    pdf.roundedRect(12, 12, pageWidth - 24, 42, 4, 4, 'F');
    pdf.setTextColor(255, 255, 255);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(20);
    pdf.text('TEGUZH', 22, 30);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
    pdf.text('DIGITAL BOARDING PASS', 22, 42);
    pdf.setFillColor(245, 158, 11);
    pdf.roundedRect(pageWidth - 70, 24, 45, 16, 3, 3, 'F');
    pdf.setTextColor(15, 23, 42);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.text(String(tData.status), pageWidth - 47.5, 34, { align: 'center' });
    pdf.setTextColor(23, 32, 51);
    pdf.setFontSize(19);
    pdf.text(`${tData.origin}  ->  ${tData.destination}`, 20, 78);
    pdf.setDrawColor(220, 226, 234);
    pdf.line(20, 87, pageWidth - 20, 87);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    const label = (name, value, x, y) => {
      pdf.setTextColor(102, 112, 133);
      pdf.text(name.toUpperCase(), x, y);
      pdf.setTextColor(23, 32, 51);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(12);
      pdf.text(String(value || 'N/A'), x, y + 8);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
    };
    label('Travel date', tData.departure_date, 20, 103);
    label('Departure', tData.departure_time?.slice(0, 5), 82, 103);
    label('Arrival', tData.arrival_time?.slice(0, 5), 137, 103);
    label('Seats', `#${tData.seat_number}`, 20, 132);
    label('Fare', `${tData.total_price} ETB`, 82, 132);
    label('Operator', tData.company_name, 137, 132);
    pdf.setFillColor(248, 250, 252);
    pdf.roundedRect(20, 158, pageWidth - 40, 30, 3, 3, 'F');
    label('Ticket number', tData.ticket_number, 28, 170);
    label('Bus plate', tData.plate_number || 'N/A', 125, 170);
    pdf.addImage(qrDataUrl, 'PNG', pageWidth - 68, 148, 42, 42);
    pdf.setTextColor(102, 112, 133);
    pdf.setFontSize(9);
    pdf.text('Present this boarding pass with valid photo ID at the departure gate.', 20, 208);
    pdf.setDrawColor(220, 226, 234);
    pdf.line(20, 216, pageWidth - 20, 216);
    pdf.setTextColor(102, 112, 133);
    pdf.text('Issued by Teguzh Transportation Platform', 20, 228);
    pdf.save(`Teguzh_Ticket_${tData.ticket_number}.pdf`);
  };

  return (
    <div className={`page ${styles.ticketsPage}`}>
      <div className="container">
        <div className={styles.header}>
          <h1 className={styles.title}>{t('myTickets')}</h1>
          <p className={styles.subtitle}>
            {t('ticketsSubtitle')}
          </p>
        </div>

        {loading ? (
          <LoadingSpinner fullPage text={t('loadingETickets')} />
        ) : tickets.length === 0 ? (
          <div className={`glass-card ${styles.emptyState}`}>
            <Ticket size={48} className={styles.emptyIcon} />
            <h3>{t('noActiveTickets')}</h3>
            <p>{t('noTicketsIssued')}</p>
          </div>
        ) : (
          <div className={styles.ticketsGrid}>
            {tickets.map((rawTicket) => {
              const ticket = normalizeTicket(rawTicket);

              return (
                <div key={ticket.id} className={`glass-card ${styles.ticketCard}`}>
                  {/* Perforated Left Section */}
                  <div className={styles.ticketMain}>
                    <div className={styles.ticketHeader}>
                      <div className={styles.companyWrap}>
                        <Bus size={18} className={styles.companyIcon} />
                        <span className={styles.companyName}>
                          {ticket.company_name}
                        </span>
                      </div>
                      <StatusBadge status={ticket.status} size="sm" />
                    </div>

                    <div className={styles.routeRow}>
                      <div className={styles.routeCity}>
                        <span className={styles.cityName}>{ticket.origin}</span>
                        <span className={styles.cityTime}>{ticket.departure_time?.slice(0, 5)}</span>
                      </div>
                      <div className={styles.routeArrowPill}>→</div>
                      <div className={`${styles.routeCity} ${styles.textRight}`}>
                        <span className={styles.cityName}>{ticket.destination}</span>
                        <span className={styles.cityTime}>{ticket.arrival_time?.slice(0, 5)}</span>
                      </div>
                    </div>

                    <div className={styles.boardingCity}>
                      <span>{t('boardingCity')}</span>
                      <strong>{ticket.boarding_city}</strong>
                    </div>

                    <div className={styles.metaRow}>
                      <div>
                        <span className={styles.metaLabel}>{t('date')}</span>
                        <span className={styles.metaVal}>{ticket.departure_date}</span>
                      </div>
                      <div>
                        <span className={styles.metaLabel}>{t('seats')}</span>
                        <span className={styles.metaSeat}>#{ticket.seat_number}</span>
                      </div>
                      <div>
                        <span className={styles.metaLabel}>{t('fare')}</span>
                        <span className={styles.metaRef}>{ticket.total_price} ETB</span>
                      </div>
                    </div>
                  </div>

                  {/* Perforated Stub */}
                  <div className={styles.ticketStub}>
                    <div className={styles.notchTop} />
                    <div className={styles.stubLine} />
                    <div className={styles.notchBottom} />

                    <div className={styles.stubContent}>
                      <img
                        className={styles.cardQr}
                        src={qrCodes[ticket.id]}
                        alt=""
                      />
                      <span className={styles.stubLabel}>{t('ticketNumber')}</span>
                      <span className={styles.stubNum}>{ticket.ticket_number}</span>

                      <button
                        type="button"
                        onClick={() => setSelectedTicket(ticket)}
                        className={`btn-primary ${styles.qrBtn}`}
                      >
                        <QrCode size={16} />
                        <span>{t('qrPass')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDownloadTicket(ticket)}
                        className={`btn-secondary ${styles.downloadBtn}`}
                      >
                        <Download size={14} />
                        <span>{t('receipt')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDownloadPdf(ticket)}
                        className={`btn-secondary ${styles.downloadBtn}`}
                      >
                        <Download size={14} />
                        <span>{t('pdf')}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* QR Code Inspection Modal */}
        <Modal
          isOpen={!!selectedTicket}
          onClose={() => setSelectedTicket(null)}
          title={t('boardingPassQrTitle')}
        >
          <div className={styles.qrModal}>
            <div className={styles.qrContainer}>
              <img
                className={styles.modalQr}
                src={selectedTicket ? qrCodes[selectedTicket.id] : undefined}
                alt={t('ticketQrAlt')}
              />
            </div>

            <span className={styles.ticketCode}>
              {selectedTicket?.ticket_number}
            </span>

            <p className={styles.scanNotice}>
              {t('conductorScanInfo')}
            </p>
          </div>
        </Modal>
      </div>
    </div>
  );
}
