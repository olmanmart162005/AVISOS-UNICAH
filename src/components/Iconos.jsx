/* =====================================================================
   Iconos — Íconos SVG de Material UI incluidos en la app.
   No dependen de la fuente de Google (que algunos navegadores como
   Brave bloquean y entonces se veía el nombre del ícono en texto).
   Uso:  <Icono nombre="school" sx={{ fontSize: 48 }} />
   ===================================================================== */
import VideocamOutlined from '@mui/icons-material/VideocamOutlined';
import MenuBookOutlined from '@mui/icons-material/MenuBookOutlined';
import AutoStoriesOutlined from '@mui/icons-material/AutoStoriesOutlined';
import SpaceDashboardOutlined from '@mui/icons-material/SpaceDashboardOutlined';
import Diversity1Outlined from '@mui/icons-material/Diversity1Outlined';
import CoPresentOutlined from '@mui/icons-material/CoPresentOutlined';
import SchoolOutlined from '@mui/icons-material/SchoolOutlined';
import School from '@mui/icons-material/School';
import SportsSoccer from '@mui/icons-material/SportsSoccer';
import Groups from '@mui/icons-material/Groups';
import Church from '@mui/icons-material/Church';
import AccountBalance from '@mui/icons-material/AccountBalance';
import Campaign from '@mui/icons-material/Campaign';
import Reorder from '@mui/icons-material/Reorder';
import Visibility from '@mui/icons-material/Visibility';
import VisibilityOff from '@mui/icons-material/VisibilityOff';
import SearchOff from '@mui/icons-material/SearchOff';
import EventBusy from '@mui/icons-material/EventBusy';
import EventNote from '@mui/icons-material/EventNote';

const MAPA = {
  // Portal
  videocam: VideocamOutlined,
  menu_book: MenuBookOutlined,
  auto_stories: AutoStoriesOutlined,
  space_dashboard: SpaceDashboardOutlined,
  diversity_1: Diversity1Outlined,
  co_present: CoPresentOutlined,
  school_outlined: SchoolOutlined,
  // Categorías
  school: School,
  sports_soccer: SportsSoccer,
  groups: Groups,
  church: Church,
  account_balance: AccountBalance,
  campaign: Campaign,
  // Varios
  reorder: Reorder,
  visibility: Visibility,
  visibility_off: VisibilityOff,
  search_off: SearchOff,
  event_busy: EventBusy,
  event_note: EventNote
};

export default function Icono({ nombre, ...props }) {
  const Componente = MAPA[nombre] || Campaign;
  return <Componente aria-hidden="true" {...props} />;
}
